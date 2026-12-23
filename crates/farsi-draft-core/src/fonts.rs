//! Offline font catalog discovery (bundled OFL fonts + local OS font scan).

use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};
use ttf_parser::{name_id, Face, PlatformId};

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
}
