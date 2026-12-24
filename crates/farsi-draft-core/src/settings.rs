//! Persistent studio preferences (`settings.json`) with schema versioning,
//! custom Auto-ZWNJ lexicon, autosave/backup policy, and keyboard shortcut overrides.

use std::collections::BTreeMap;
use std::path::Path;

use serde::{Deserialize, Serialize};

pub const SETTINGS_SCHEMA_VERSION: u32 = 1;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ZwnjLexiconConfig {
    /// Words after "می"/"نمی" or standalone stems where Auto-ZWNJ must NEVER fire.
    #[serde(default)]
    pub deny_words: Vec<String>,
    /// Custom space-separated pairs (e.g., `"خوش آمدید"` -> `"خوش‌آمدید"`) that Auto-ZWNJ should join.
    #[serde(default)]
    pub custom_joins: Vec<String>,
}

impl Default for ZwnjLexiconConfig {
    fn default() -> Self {
        Self {
            deny_words: Vec::new(),
            custom_joins: vec![
                "خوش آمدید".into(),
                "برنامه ریزی".into(),
                "فیلم نامه".into(),
                "نمایش نامه".into(),
            ],
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AutosavePolicy {
    pub enabled: bool,
    pub debounce_ms: u32,
    pub auto_snapshot_interval_min: u32,
    pub max_snapshots: u32,
}

impl Default for AutosavePolicy {
    fn default() -> Self {
        Self {
            enabled: true,
            debounce_ms: 450,
            auto_snapshot_interval_min: 15,
            max_snapshots: 50,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AppSettings {
    pub schema_version: u32,
    pub locale: String,
    pub theme: String,
    pub zoom_percent: u16,
    pub show_zwnj_dots: bool,
    pub auto_zwnj_enabled: bool,
    pub normalize_enabled: bool,
    pub typewriter_scroll: bool,
    pub daily_word_goal: u32,
    pub default_sprint_minutes: u16,
    pub zwnj_lexicon: ZwnjLexiconConfig,
    pub autosave: AutosavePolicy,
    pub keybindings: BTreeMap<String, String>,
}

impl Default for AppSettings {
    fn default() -> Self {
        let mut keybindings = BTreeMap::new();
        keybindings.insert("commandPalette".into(), "Ctrl+K".into());
        keybindings.insert("findReplace".into(), "Ctrl+F".into());
        keybindings.insert("toggleInspector".into(), "Ctrl+Shift+I".into());
        keybindings.insert("addNote".into(), "Ctrl+Alt+N".into());
        keybindings.insert("toggleTypewriter".into(), "Ctrl+Shift+T".into());
        keybindings.insert("runHygiene".into(), "Ctrl+Shift+K".into());
        keybindings.insert("openSettings".into(), "Ctrl+,".into());
        keybindings.insert("quickPdf".into(), "Ctrl+P".into());
        Self {
            schema_version: SETTINGS_SCHEMA_VERSION,
            locale: "fa".into(),
            theme: "light".into(),
            zoom_percent: 100,
            show_zwnj_dots: false,
            auto_zwnj_enabled: true,
            normalize_enabled: true,
            typewriter_scroll: false,
            daily_word_goal: 1000,
            default_sprint_minutes: 25,
            zwnj_lexicon: ZwnjLexiconConfig::default(),
            autosave: AutosavePolicy::default(),
            keybindings,
        }
    }
}

impl AppSettings {
    pub fn sanitized(mut self) -> Self {
        self.schema_version = SETTINGS_SCHEMA_VERSION;
        if self.locale != "en" {
            self.locale = "fa".into();
        }
        if self.theme != "dark" {
            self.theme = "light".into();
        }
        self.zoom_percent = self.zoom_percent.clamp(75, 150);
        self.daily_word_goal = self.daily_word_goal.clamp(100, 20_000);
        self.default_sprint_minutes = self.default_sprint_minutes.clamp(5, 120);
        self.autosave.debounce_ms = self.autosave.debounce_ms.clamp(150, 5000);
        self.autosave.auto_snapshot_interval_min =
            self.autosave.auto_snapshot_interval_min.clamp(0, 240);
        self.autosave.max_snapshots = self.autosave.max_snapshots.clamp(5, 200);
        self
    }

    pub fn load_or_default(path: &Path) -> Self {
        match std::fs::read_to_string(path) {
            Ok(raw) => serde_json::from_str::<AppSettings>(&raw)
                .map(AppSettings::sanitized)
                .unwrap_or_default(),
            Err(_) => Self::default(),
        }
    }

    pub fn save_atomic(&self, path: &Path) -> Result<(), String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let clean = self.clone().sanitized();
        let json = serde_json::to_string_pretty(&clean).map_err(|e| e.to_string())?;
        let tmp = path.with_extension("json.tmp");
        std::fs::write(&tmp, json.as_bytes()).map_err(|e| e.to_string())?;
        std::fs::rename(&tmp, path).map_err(|e| e.to_string())?;
        Ok(())
    }
}
