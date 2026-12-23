//! Persistent user custom template store (`templates.json` in Tauri app data dir).

use std::path::{Path, PathBuf};

use farsi_draft_core::model::{builtin_templates, TemplateDefinition};

const MAX_CUSTOM_TEMPLATES: usize = 100;
const TEMPLATES_FILENAME: &str = "templates.json";

pub struct TemplateStore {
    path: PathBuf,
    custom: Vec<TemplateDefinition>,
}

impl TemplateStore {
    pub fn in_memory() -> Self {
        Self {
            path: PathBuf::new(),
            custom: Vec::new(),
        }
    }

    pub fn open_in_dir(dir: impl AsRef<Path>) -> Self {
        let dir = dir.as_ref();
        let _ = std::fs::create_dir_all(dir);
        let path = dir.join(TEMPLATES_FILENAME);
        let custom = if path.is_file() {
            std::fs::read_to_string(&path)
                .ok()
                .and_then(|raw| serde_json::from_str::<Vec<TemplateDefinition>>(&raw).ok())
                .map(|list| {
                    list.into_iter()
                        .filter(|t| {
                            !t.id.trim().is_empty()
                                && TemplateDefinition::builtin_by_id(t.id.trim()).is_none()
                        })
                        .map(|mut t| {
                            t.id = t.id.trim().to_string();
                            t.is_builtin = false;
                            t
                        })
                        .take(MAX_CUSTOM_TEMPLATES)
                        .collect()
                })
                .unwrap_or_default()
        } else {
            Vec::new()
        };
        Self { path, custom }
    }

    #[allow(dead_code)]
    pub fn in_dir(dir: impl AsRef<Path>) -> Self {
        Self::open_in_dir(dir)
    }

    pub fn list_all(&self) -> Vec<TemplateDefinition> {
        let mut all = builtin_templates();
        all.extend(self.custom.iter().cloned());
        all
    }

    pub fn find_by_id(&self, id: &str) -> Option<TemplateDefinition> {
        TemplateDefinition::builtin_by_id(id)
            .or_else(|| self.custom.iter().find(|t| t.id == id).cloned())
    }

    fn persist(&self, list: &[TemplateDefinition]) -> Result<(), String> {
        if self.path.as_os_str().is_empty() {
            return Ok(());
        }
        if let Some(parent) = self.path.parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
        }
        let json = serde_json::to_string_pretty(list).map_err(|e| e.to_string())?;
        let tmp_path = self.path.with_extension("json.tmp");
        std::fs::write(&tmp_path, json).map_err(|e| e.to_string())?;
        if let Err(err) = std::fs::rename(&tmp_path, &self.path) {
            let _ = std::fs::remove_file(&tmp_path);
            return Err(err.to_string());
        }
        Ok(())
    }

    pub fn save_custom(&mut self, mut tpl: TemplateDefinition) -> Result<Vec<TemplateDefinition>, String> {
        let id = tpl.id.trim().to_string();
        if id.is_empty() {
            return Err("template id must not be empty".to_string());
        }
        if TemplateDefinition::builtin_by_id(&id).is_some() {
            return Err(format!("cannot overwrite built-in template '{id}'"));
        }
        tpl.id = id;
        tpl.is_builtin = false;

        let mut next = self.custom.clone();
        if let Some(idx) = next.iter().position(|t| t.id == tpl.id) {
            next[idx] = tpl;
        } else {
            if next.len() >= MAX_CUSTOM_TEMPLATES {
                return Err(format!(
                    "custom template limit ({MAX_CUSTOM_TEMPLATES}) reached"
                ));
            }
            next.push(tpl);
        }

        self.persist(&next)?;
        self.custom = next;
        Ok(self.list_all())
    }

    pub fn delete_custom(&mut self, id: &str) -> Result<Vec<TemplateDefinition>, String> {
        if TemplateDefinition::builtin_by_id(id).is_some() {
            return Err(format!("cannot delete built-in template '{id}'"));
        }
        let mut next = self.custom.clone();
        next.retain(|t| t.id != id);
        self.persist(&next)?;
        self.custom = next;
        Ok(self.list_all())
    }
}
