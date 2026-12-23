//! Import/export codecs for Farsi Draft: Typst PDF, FDX, Fountain, RTL DOCX, and Markdown.

pub mod docx;
pub mod fdx;
pub mod fountain;
pub mod markdown;
pub mod pdf_typst;

#[derive(Debug, thiserror::Error)]
pub enum CodecError {
    #[error("PDF render error: {0}")]
    Pdf(String),
    #[error("XML error: {0}")]
    Xml(String),
    #[error("ZIP error: {0}")]
    Zip(String),
    #[error("Parse error: {0}")]
    Parse(String),
    #[error("Security violation: {0}")]
    SecurityViolation(String),
    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),
}
