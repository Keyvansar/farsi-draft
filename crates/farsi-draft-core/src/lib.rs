//! Farsi Draft (`فارسی‌درفت`) pure Rust core engine.
//! Zero GUI / Tauri coupling — all logic is tested directly via `cargo test -p farsi-draft-core`.

pub mod analytics;
pub mod codecs;
pub mod diff;
pub mod fonts;
pub mod model;
pub mod pagination;
pub mod persian;
pub mod settings;
pub mod smart_type;
pub mod storage;

/// Smoke check delegating to the single Typst PDF renderer in `codecs::pdf_typst`.
pub fn smoke_render_pdf() -> Result<Vec<u8>, String> {
    let doc = model::ScriptDocument {
        id: "smoke".into(),
        mode: model::ScriptMode::Screenplay,
        layout_style: model::LayoutStyle::FinalDraftRtlBlock,
        font_preset: "vazirmatn".into(),
        paper_size: model::PaperSize::A4,
        watermark_text: None,
        title_page: model::TitlePage {
            title: "فارسی‌درفت".into(),
            subtitle: None,
            author: String::new(),
            adaptor_or_translator: None,
            contact: None,
            draft_date: None,
            copyright_note: None,
            cast_list: None,
            notes: None,
        },
        blocks: vec![],
        beats: vec![],
        custom_smart_type: vec![],
        script_direction: model::ScriptDirection::Rtl,
        template_id: "final_draft_rtl_block".into(),
        custom_template: None,
        ..Default::default()
    };
    codecs::pdf_typst::export_pdf(&doc).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn smoke_pdf_contains_header() {
        let bytes = smoke_render_pdf().expect("typst-bake PDF render should succeed");
        assert!(bytes.starts_with(b"%PDF-1."), "expected PDF header");
        assert!(
            bytes.len() > 5_000,
            "expected embedded Persian font payload (> 5 KB), got {} bytes",
            bytes.len()
        );
    }
}
