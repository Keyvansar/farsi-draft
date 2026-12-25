//! Offline font catalog discovery (bundled OFL fonts + local OS font scan).

use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

use serde::{Deserialize, Serialize};
use ttf_parser::{name_id, Face, PlatformId};

pub const BUNDLED_FONT_BLOBS: [&[u8]; 6] = [
    include_bytes!("../../../assets/fonts/ttf/Vazirmatn-Regular.ttf"),
    include_bytes!("../../../assets/fonts/ttf/Vazirmatn-Bold.ttf"),
    include_bytes!("../../../assets/fonts/ttf/Parastoo.ttf"),
    include_bytes!("../../../assets/fonts/ttf/Parastoo-Bold.ttf"),
    include_bytes!("../../../assets/fonts/ttf/IBMPlexSans-Regular.ttf"),
    include_bytes!("../../../assets/fonts/ttf/IBMPlexSans-Bold.ttf"),
];

const MAX_SCAN_FILE_BYTES: u64 = 30 * 1024 * 1024;
const MAX_LOAD_FILE_BYTES: u64 = 25 * 1024 * 1024;
const MAX_FILES_PER_FAMILY: usize = 4;
const MAX_SCAN_DEPTH: usize = 6;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FontCatalogEntry {
    pub family: String,
    pub is_bundled: bool,
    pub has_bold: bool,
    pub has_italic: bool,
}

#[derive(Debug, Clone)]
pub struct SystemFontRecord {
    pub family: String,
    pub has_bold: bool,
    pub has_italic: bool,
    pub paths: Vec<PathBuf>,
}

static SYSTEM_FONTS: OnceLock<Vec<SystemFontRecord>> = OnceLock::new();

struct FontAdvanceMetrics {
    avg_advance_em: f32,
    space_advance_em: f32,
    advances_em: HashMap<char, f32>,
}

static ADVANCE_METRICS_CACHE: OnceLock<Mutex<HashMap<(String, bool), Arc<FontAdvanceMetrics>>>> =
    OnceLock::new();

fn build_advance_metrics(bytes: &[u8]) -> Option<FontAdvanceMetrics> {
    let face = Face::parse(bytes, 0).ok()?;
    let upm = f32::from(face.units_per_em()).max(1.0);
    let mut advances_em = HashMap::new();

    let mut insert_char = |ch: char| {
        if let Some(gid) = face.glyph_index(ch) {
            if let Some(adv) = face.glyph_hor_advance(gid) {
                advances_em.insert(ch, adv as f32 / upm);
            }
        }
    };

    for code in 0x20u32..=0x7Eu32 {
        if let Some(ch) = char::from_u32(code) {
            insert_char(ch);
        }
    }
    for code in (0x0600u32..=0x06FFu32)
        .chain(0xFB50u32..=0xFDFFu32)
        .chain(0xFE70u32..=0xFEFFu32)
    {
        if let Some(ch) = char::from_u32(code) {
            insert_char(ch);
        }
    }
    for ch in ['«', '»', '—', '–', '…', '،', '؛', '؟'] {
        insert_char(ch);
    }

    let space_advance_em = advances_em.get(&' ').copied().filter(|&v| v > 0.0).unwrap_or(0.28);

    let mut sum = 0.0f32;
    let mut count = 0usize;
    for ch in ('a'..='z').chain('A'..='Z').chain([
        'ا', 'ب', 'پ', 'ت', 'ث', 'ج', 'چ', 'ح', 'خ', 'د', 'ذ', 'ر', 'ز', 'ژ', 'س', 'ش', 'ص', 'ض',
        'ط', 'ظ', 'ع', 'غ', 'ف', 'ق', 'ک', 'گ', 'ل', 'م', 'ن', 'و', 'ه', 'ی',
    ]) {
        if let Some(&adv) = advances_em.get(&ch) {
            if adv > 0.0 {
                sum += adv;
                count += 1;
            }
        }
    }
    let avg_advance_em = if count > 0 { sum / count as f32 } else { 0.52 };

    Some(FontAdvanceMetrics {
        avg_advance_em,
        space_advance_em,
        advances_em,
    })
}

fn bundled_blob_for_family(font_family: &str, bold: bool) -> Option<&'static [u8]> {
    match normalize_family_fuzzy(font_family).as_str() {
        "vazirmatn" => Some(BUNDLED_FONT_BLOBS[if bold { 1 } else { 0 }]),
        "parastoo" => Some(BUNDLED_FONT_BLOBS[if bold { 3 } else { 2 }]),
        "ibmplexsans" => Some(BUNDLED_FONT_BLOBS[if bold { 5 } else { 4 }]),
        _ => None,
    }
}

fn fallback_bundled_blob(font_family: &str, bold: bool) -> &'static [u8] {
    let lower = font_family.trim().to_ascii_lowercase();
    if ["lotus", "nazanin", "mitra", "zar", "roy", "badr", "titr", "parastoo"]
        .iter()
        .any(|k| lower.contains(k))
    {
        BUNDLED_FONT_BLOBS[if bold { 3 } else { 2 }]
    } else if ["calibri", "arial", "helvetica", "courier", "times", "ibm"]
        .iter()
        .any(|k| lower.contains(k))
    {
        BUNDLED_FONT_BLOBS[if bold { 5 } else { 4 }]
    } else {
        BUNDLED_FONT_BLOBS[if bold { 1 } else { 0 }]
    }
}

fn load_advance_metrics(font_family: &str, bold: bool) -> Arc<FontAdvanceMetrics> {
    let key = (normalize_family_fuzzy(font_family), bold);
    let cache = ADVANCE_METRICS_CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    if let Ok(guard) = cache.lock() {
        if let Some(m) = guard.get(&key) {
            return Arc::clone(m);
        }
    }

    let built = bundled_blob_for_family(font_family, bold)
        .and_then(build_advance_metrics)
        .or_else(|| {
            let files = load_font_files_for_families(&[font_family]);
            if files.is_empty() {
                return None;
            }
            let matching = files.iter().find(|bytes| {
                Face::parse(bytes, 0).ok().is_some_and(|face| {
                    let is_bold = face.is_bold() || face.weight().to_number() >= 600;
                    is_bold == bold
                })
            });
            let chosen = matching.or_else(|| files.first())?;
            build_advance_metrics(chosen)
        })
        .or_else(|| build_advance_metrics(fallback_bundled_blob(font_family, bold)))
        .unwrap_or_else(|| FontAdvanceMetrics {
            avg_advance_em: 0.52,
            space_advance_em: 0.28,
            advances_em: HashMap::new(),
        });

    let arc = Arc::new(built);
    if let Ok(mut guard) = cache.lock() {
        guard.insert(key, Arc::clone(&arc));
    }
    arc
}

fn is_zero_width_or_mark(ch: char) -> bool {
    let code = ch as u32;
    matches!(ch, '\u{200C}' | '\u{200D}' | '\u{200E}' | '\u{200F}' | '\u{FEFF}')
        || (0x064B..=0x065F).contains(&code)
        || code == 0x0670
        || (0x0610..=0x061A).contains(&code)
}

fn is_arabic_letter(ch: char) -> bool {
    ('\u{0621}'..='\u{064A}').contains(&ch)
        || matches!(ch, 'پ' | 'چ' | 'ژ' | 'ک' | 'گ' | 'ی' | 'آ')
}

pub fn measure_text_width_mm(text: &str, font_family: &str, font_size_pt: f32, bold: bool) -> f32 {
    if text.is_empty() {
        return 0.0;
    }
    let metrics = load_advance_metrics(font_family, bold);
    let pt_mm = font_size_pt.clamp(6.0, 48.0) * (25.4 / 72.0);
    let chars: Vec<char> = text.chars().collect();
    let mut total_em = 0.0f32;

    for (idx, &ch) in chars.iter().enumerate() {
        if is_zero_width_or_mark(ch) {
            continue;
        }
        if ch == ' ' {
            total_em += metrics.space_advance_em;
            continue;
        }
        let adv = metrics
            .advances_em
            .get(&ch)
            .copied()
            .filter(|&v| v > 0.0)
            .unwrap_or(metrics.avg_advance_em);

        if is_arabic_letter(ch) {
            let prev_is_arabic = chars[..idx]
                .iter()
                .rev()
                .find(|&&c| !matches!(c as u32, 0x064B..=0x065F | 0x0670 | 0x0610..=0x061A))
                .is_some_and(|&c| is_arabic_letter(c));
            let next_is_arabic = chars[idx + 1..]
                .iter()
                .find(|&&c| !matches!(c as u32, 0x064B..=0x065F | 0x0670 | 0x0610..=0x061A))
                .is_some_and(|&c| is_arabic_letter(c));
            if prev_is_arabic || next_is_arabic {
                total_em += adv * 0.85;
            } else {
                total_em += adv;
            }
        } else {
            total_em += adv;
        }
    }

    total_em * pt_mm
}

fn font_scan_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    #[cfg(target_os = "windows")]
    {
        dirs.push(PathBuf::from(r"C:\Windows\Fonts"));
        if let Some(windir) = std::env::var_os("WINDIR") {
            let p = PathBuf::from(windir).join("Fonts");
            if !dirs.contains(&p) {
                dirs.push(p);
            }
        }
        if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
            dirs.push(
                PathBuf::from(local_app_data)
                    .join("Microsoft")
                    .join("Windows")
                    .join("Fonts"),
            );
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        dirs.push(PathBuf::from("/usr/share/fonts"));
        dirs.push(PathBuf::from("/usr/local/share/fonts"));
        if let Some(home) = std::env::var_os("HOME") {
            dirs.push(PathBuf::from(home).join(".local/share/fonts"));
        }
    }
    dirs
}

fn is_supported_font_ext(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|ext| {
            ext.eq_ignore_ascii_case("ttf")
                || ext.eq_ignore_ascii_case("otf")
                || ext.eq_ignore_ascii_case("ttc")
        })
}

fn is_loadable_font_ext(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("ttf") || ext.eq_ignore_ascii_case("otf"))
}

fn extract_name_string(face: &Face<'_>, target_name_id: u16) -> Option<String> {
    let mut fallback: Option<String> = None;
    for name in face.names() {
        if name.name_id != target_name_id {
            continue;
        }
        let is_english_win =
            name.platform_id == PlatformId::Windows && name.language_id == 0x0409;
        let is_unicode = name.is_unicode();
        let is_mac_roman = name.platform_id == PlatformId::Macintosh && name.encoding_id == 0;

        let decoded = if is_unicode {
            name.to_string()
        } else if is_mac_roman {
            std::str::from_utf8(name.name)
                .ok()
                .map(|s| s.to_string())
        } else {
            None
        };

        if let Some(s) = decoded.map(|v| v.trim().to_string()).filter(|v| !v.is_empty()) {
            if is_english_win {
                return Some(s);
            }
            if fallback.is_none() || is_unicode {
                fallback = Some(s);
            }
        }
    }
    fallback
}

fn parse_font_metadata(path: &Path) -> Option<(String, bool, bool)> {
    let meta = fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() == 0 || meta.len() > MAX_SCAN_FILE_BYTES {
        return None;
    }
    let mut buf = Vec::with_capacity(meta.len() as usize);
    File::open(path)
        .ok()?
        .take(MAX_SCAN_FILE_BYTES + 1)
        .read_to_end(&mut buf)
        .ok()?;
    if buf.len() as u64 > MAX_SCAN_FILE_BYTES {
        return None;
    }

    let face = Face::parse(&buf, 0).ok()?;
    let family = extract_name_string(&face, name_id::TYPOGRAPHIC_FAMILY)
        .or_else(|| extract_name_string(&face, name_id::FAMILY))?;
    let has_bold = face.is_bold() || face.weight().to_number() >= 600;
    let has_italic = face.is_italic() || face.is_oblique();
    Some((family, has_bold, has_italic))
}

fn collect_font_files(dir: &Path, depth: usize, out: &mut Vec<PathBuf>) {
    if depth > MAX_SCAN_DEPTH {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if let Ok(ft) = entry.file_type() {
            if ft.is_dir() {
                collect_font_files(&path, depth + 1, out);
            } else if ft.is_file() && is_supported_font_ext(&path) {
                out.push(path);
            }
        }
    }
}

fn scan_system_fonts() -> Vec<SystemFontRecord> {
    let mut files = Vec::new();
    for dir in font_scan_dirs() {
        if dir.is_dir() {
            collect_font_files(&dir, 0, &mut files);
        }
    }
    files.sort();

    let mut by_key: HashMap<String, SystemFontRecord> = HashMap::new();
    for path in files {
        let Some((family, has_bold, has_italic)) = parse_font_metadata(&path) else {
            continue;
        };
        let key = family.to_lowercase();
        let entry = by_key.entry(key).or_insert_with(|| SystemFontRecord {
            family: family.clone(),
            has_bold: false,
            has_italic: false,
            paths: Vec::new(),
        });
        entry.has_bold |= has_bold;
        entry.has_italic |= has_italic;
        if !entry.paths.contains(&path) {
            entry.paths.push(path);
        }
    }

    let mut records: Vec<SystemFontRecord> = by_key.into_values().collect();
    records.sort_by(|a, b| a.family.to_lowercase().cmp(&b.family.to_lowercase()));
    records
}

fn system_fonts() -> &'static [SystemFontRecord] {
    SYSTEM_FONTS.get_or_init(scan_system_fonts)
}

fn normalize_family_fuzzy(name: &str) -> String {
    name.chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .flat_map(|c| c.to_lowercase())
        .collect()
}

pub fn list_available_fonts() -> Vec<FontCatalogEntry> {
    let bundled = [
        FontCatalogEntry {
            family: "Vazirmatn".to_string(),
            is_bundled: true,
            has_bold: true,
            has_italic: false,
        },
        FontCatalogEntry {
            family: "Parastoo".to_string(),
            is_bundled: true,
            has_bold: true,
            has_italic: false,
        },
        FontCatalogEntry {
            family: "IBM Plex Sans".to_string(),
            is_bundled: true,
            has_bold: true,
            has_italic: false,
        },
    ];

    let mut seen: HashSet<String> = bundled
        .iter()
        .map(|b| b.family.to_lowercase())
        .collect();

    let mut out = Vec::from(bundled);
    for rec in system_fonts() {
        let key = rec.family.to_lowercase();
        if seen.insert(key) {
            out.push(FontCatalogEntry {
                family: rec.family.clone(),
                is_bundled: false,
                has_bold: rec.has_bold,
                has_italic: rec.has_italic,
            });
        }
    }
    out
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FontDiagnosticItem {
    pub family: String,
    /// `"persian"` or `"latin"`.
    pub role: String,
    /// Active bundled offline fallback family (`"Parastoo"`, `"Vazirmatn"`, or `"IBM Plex Sans"`).
    pub fallback: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FontDiagnostics {
    pub checked_families: Vec<String>,
    pub missing_fonts: Vec<FontDiagnosticItem>,
    pub all_available: bool,
}

fn fallback_for_missing_font(family: &str, role: &str) -> &'static str {
    if role == "latin" {
        return "IBM Plex Sans";
    }
    let fuzzy = normalize_family_fuzzy(family);
    const CLASSIC_HINTS: [&str; 7] = [
        "lotus", "nazanin", "zar", "mitra", "roya", "parastoo", "serif",
    ];
    if CLASSIC_HINTS.iter().any(|hint| fuzzy.contains(hint)) {
        "Parastoo"
    } else {
        "Vazirmatn"
    }
}

pub fn validate_template_fonts(template: &crate::model::TemplateDefinition) -> FontDiagnostics {
    let available = list_available_fonts();
    let available_exact: HashSet<String> = available
        .iter()
        .map(|entry| entry.family.to_lowercase())
        .collect();
    let available_fuzzy: HashSet<String> = available
        .iter()
        .map(|entry| normalize_family_fuzzy(&entry.family))
        .collect();

    let mut seen: HashSet<String> = HashSet::new();
    let mut checked_families = Vec::new();
    let mut missing_fonts = Vec::new();

    let mut check_family = |raw: &str, role: &str| {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return;
        }
        let key = format!("{role}:{}", trimmed.to_lowercase());
        if !seen.insert(key) {
            return;
        }
        if !checked_families
            .iter()
            .any(|existing: &String| existing.eq_ignore_ascii_case(trimmed))
        {
            checked_families.push(trimmed.to_string());
        }
        let exact = trimmed.to_lowercase();
        let fuzzy = normalize_family_fuzzy(trimmed);
        let found = available_exact.contains(&exact)
            || (!fuzzy.is_empty() && available_fuzzy.contains(&fuzzy));
        if !found {
            missing_fonts.push(FontDiagnosticItem {
                family: trimmed.to_string(),
                role: role.to_string(),
                fallback: fallback_for_missing_font(trimmed, role).to_string(),
            });
        }
    };

    check_family(&template.default_font_family, "persian");
    check_family(&template.default_latin_font_family, "latin");
    for spec in [
        &template.act_heading,
        &template.scene_heading,
        &template.action,
        &template.character,
        &template.parenthetical,
        &template.inline_parenthetical,
        &template.dialogue,
        &template.stage_direction,
        &template.transition,
        &template.shot,
    ] {
        if let Some(ref f) = spec.font_family {
            check_family(f, "persian");
        }
        if let Some(ref f) = spec.latin_font_family {
            check_family(f, "latin");
        }
    }

    let all_available = missing_fonts.is_empty();
    FontDiagnostics {
        checked_families,
        missing_fonts,
        all_available,
    }
}

pub fn load_font_files_for_families(families: &[&str]) -> Vec<Vec<u8>> {
    let records = system_fonts();
    let mut loaded_paths: HashSet<PathBuf> = HashSet::new();
    let mut blobs = Vec::new();

    for req in families {
        let req_trimmed = req.trim();
        if req_trimmed.is_empty() {
            continue;
        }
        let req_lower = req_trimmed.to_lowercase();
        let req_fuzzy = normalize_family_fuzzy(req_trimmed);

        let exact_matches: Vec<&SystemFontRecord> = records
            .iter()
            .filter(|r| r.family.to_lowercase() == req_lower)
            .collect();

        let matched: Vec<&SystemFontRecord> = if !exact_matches.is_empty() {
            exact_matches
        } else {
            records
                .iter()
                .filter(|r| normalize_family_fuzzy(&r.family) == req_fuzzy)
                .collect()
        };

        let mut family_count = 0usize;
        for rec in matched {
            for path in &rec.paths {
                if family_count >= MAX_FILES_PER_FAMILY {
                    break;
                }
                if !is_loadable_font_ext(path) || loaded_paths.contains(path) {
                    continue;
                }
                let Ok(meta) = fs::metadata(path) else {
                    continue;
                };
                if !meta.is_file() || meta.len() == 0 || meta.len() > MAX_LOAD_FILE_BYTES {
                    continue;
                }
                let mut buf = Vec::with_capacity(meta.len() as usize);
                if let Ok(file) = File::open(path) {
                    if file.take(MAX_LOAD_FILE_BYTES + 1).read_to_end(&mut buf).is_ok()
                        && (buf.len() as u64) <= MAX_LOAD_FILE_BYTES
                    {
                        loaded_paths.insert(path.clone());
                        blobs.push(buf);
                        family_count += 1;
                    }
                }
            }
        }
    }

    blobs
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn list_available_fonts_includes_bundled_and_does_not_panic() {
        let catalog = list_available_fonts();
        assert!(catalog.len() >= 3);
        assert_eq!(catalog[0].family, "Vazirmatn");
        assert!(catalog[0].is_bundled);
        assert_eq!(catalog[1].family, "Parastoo");
        assert!(catalog[1].is_bundled);
        assert_eq!(catalog[2].family, "IBM Plex Sans");
        assert!(catalog[2].is_bundled);
    }

    #[test]
    fn load_font_files_handles_missing_and_fuzzy_names_safely() {
        let empty = load_font_files_for_families(&["__NonExistentFontFamily_XYZ__"]);
        assert!(empty.is_empty());
        assert_eq!(normalize_family_fuzzy("B Lotus"), "blotus");
        assert_eq!(normalize_family_fuzzy("B-Nazanin"), "bnazanin");
    }

    #[test]
    fn validate_template_fonts_reports_missing_with_fallbacks_and_deduplicates() {
        let bundled = crate::model::TemplateDefinition::builtin_by_id("final_draft_rtl_block")
            .expect("builtin final_draft_rtl_block template");
        let ok_diag = validate_template_fonts(&bundled);
        assert!(ok_diag.all_available);
        assert!(ok_diag.missing_fonts.is_empty());

        let mut custom = bundled;
        custom.default_font_family = "__MissingPersianLotus__".into();
        custom.default_latin_font_family = "__MissingLatinFont__".into();
        custom.dialogue.font_family = Some("__MissingPersianLotus__".into());
        custom.action.latin_font_family = Some("__MissingLatinFont__".into());
        let diag = validate_template_fonts(&custom);
        assert!(!diag.all_available);
        assert_eq!(diag.missing_fonts.len(), 2);
        let fa = diag
            .missing_fonts
            .iter()
            .find(|m| m.role == "persian")
            .expect("missing persian");
        assert_eq!(fa.family, "__MissingPersianLotus__");
        assert_eq!(fa.fallback, "Parastoo");
        let en = diag
            .missing_fonts
            .iter()
            .find(|m| m.role == "latin")
            .expect("missing latin");
        assert_eq!(en.family, "__MissingLatinFont__");
        assert_eq!(en.fallback, "IBM Plex Sans");
    }

    #[test]
    fn ttf_parser_measure_text_width_respects_size_bold_glyphs_and_zero_width_marks() {
        let w_11 = measure_text_width_mm("سلام دنیا", "Vazirmatn", 11.0, false);
        let w_14 = measure_text_width_mm("سلام دنیا", "Vazirmatn", 14.0, false);
        assert!(w_14 > w_11, "expected 14pt ({w_14}) > 11pt ({w_11})");

        let w_reg = measure_text_width_mm("سلام دنیا", "Vazirmatn", 12.0, false);
        let w_bold = measure_text_width_mm("سلام دنیا", "Vazirmatn", 12.0, true);
        assert!(w_bold >= w_reg, "expected bold ({w_bold}) >= regular ({w_reg})");

        let w_wide = measure_text_width_mm("WWWWW", "IBM Plex Sans", 12.0, false);
        let w_narrow = measure_text_width_mm("iiiii", "IBM Plex Sans", 12.0, false);
        assert!(
            w_wide > w_narrow,
            "expected WWWWW ({w_wide}) > iiiii ({w_narrow})"
        );

        let w_plain = measure_text_width_mm("سلام", "Vazirmatn", 12.0, false);
        let w_zwnj = measure_text_width_mm("سلام\u{200C}", "Vazirmatn", 12.0, false);
        assert!(
            (w_zwnj - w_plain).abs() < 0.01,
            "expected ZWNJ delta < 0.01mm, got {}",
            (w_zwnj - w_plain).abs()
        );

        let w_lotus = measure_text_width_mm("سلام دنیا", "B Lotus", 12.0, false);
        assert!(w_lotus > 0.0, "expected positive fallback width for B Lotus");
    }
}
