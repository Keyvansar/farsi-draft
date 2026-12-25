//! Portable single-file `.fdrst` SQLite persistence with v1->v2->v3 migration, FIFO snapshots, and pre-restore safety.

use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use chrono::Utc;
use rusqlite::{params, Connection, OpenFlags, OptionalExtension, Transaction};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::model::{
    default_template_id_for_layout, BeatCard, BlockDirection, ElementKind, LayoutStyle, PaperSize,
    ScriptBlock, ScriptDirection, ScriptDocument, ScriptMode, TitlePage,
};

pub const SCHEMA_VERSION: i64 = 3;
pub const MAX_SNAPSHOTS: usize = 50;
pub const MAX_RECOVERY_SLOTS: usize = 3;

#[derive(Debug, thiserror::Error)]
pub enum StorageError {
    #[error("SQLite error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("JSON serialization error: {0}")]
    Json(#[from] serde_json::Error),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Not found: {0}")]
    NotFound(String),
    #[error("Invalid data: {0}")]
    InvalidData(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RecoverySlotInfo {
    pub slot_id: String,
    pub file_name: String,
    pub doc_id: String,
    pub title: String,
    pub source_path: Option<String>,
    pub saved_at_utc: String,
    pub block_count: usize,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct RecoveryManifest {
    pub schema_version: u32,
    pub slots: Vec<RecoverySlotInfo>,
}

#[derive(Debug, Clone)]
pub struct RecoveryStore {
    dir: PathBuf,
}

impl RecoveryStore {
    pub fn new(dir: impl AsRef<Path>) -> Self {
        Self {
            dir: dir.as_ref().to_path_buf(),
        }
    }

    fn manifest_path(&self) -> PathBuf {
        self.dir.join("recovery.json")
    }

    fn read_manifest(&self) -> RecoveryManifest {
        let path = self.manifest_path();
        let Ok(raw) = fs::read_to_string(&path) else {
            return RecoveryManifest {
                schema_version: 1,
                slots: Vec::new(),
            };
        };
        serde_json::from_str::<RecoveryManifest>(&raw).unwrap_or(RecoveryManifest {
            schema_version: 1,
            slots: Vec::new(),
        })
    }

    fn write_manifest(&self, manifest: &RecoveryManifest) -> Result<(), StorageError> {
        fs::create_dir_all(&self.dir)?;
        let tmp = self.dir.join("recovery.json.tmp");
        let target = self.manifest_path();
        let data = serde_json::to_vec_pretty(manifest)?;
        fs::write(&tmp, data)?;
        if fs::rename(&tmp, &target).is_err() {
            let _ = fs::remove_file(&target);
            fs::rename(&tmp, &target)?;
        }
        Ok(())
    }

    fn remove_slot_files(&self, file_name: &str) {
        let _ = fs::remove_file(self.dir.join(file_name));
        let _ = fs::remove_file(self.dir.join(format!("{file_name}-wal")));
        let _ = fs::remove_file(self.dir.join(format!("{file_name}-shm")));
    }

    pub fn write_checkpoint(
        &self,
        doc: &ScriptDocument,
        source_path: Option<&Path>,
    ) -> Result<RecoverySlotInfo, StorageError> {
        fs::create_dir_all(&self.dir)?;
        let slot_id = Uuid::new_v4().to_string();
        let file_name = format!("slot-{slot_id}.fdrst");
        let tmp_name = format!("slot-{slot_id}.fdrst.tmp");
        let tmp_path = self.dir.join(&tmp_name);
        let final_path = self.dir.join(&file_name);

        // Flush WAL and switch to DELETE journal mode before dropping connection
        // so Windows releases all file locks and produces a single self-contained file.
        {
            let mut store = ProjectStore::open(&tmp_path)?;
            store.save_document(doc)?;
            store
                .conn
                .execute_batch("PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;")?;
        }
        let _ = fs::remove_file(self.dir.join(format!("{tmp_name}-wal")));
        let _ = fs::remove_file(self.dir.join(format!("{tmp_name}-shm")));

        if fs::rename(&tmp_path, &final_path).is_err() {
            let _ = fs::remove_file(&final_path);
            fs::rename(&tmp_path, &final_path)?;
        }

        let title = {
            let trimmed = doc.title_page.title.trim();
            if trimmed.is_empty() {
                "بدون عنوان".to_string()
            } else {
                trimmed.to_string()
            }
        };

        let info = RecoverySlotInfo {
            slot_id,
            file_name,
            doc_id: doc.id.clone(),
            title,
            source_path: source_path.map(|p| p.to_string_lossy().to_string()),
            saved_at_utc: Utc::now().to_rfc3339(),
            block_count: doc.blocks.len(),
        };

        let mut manifest = self.read_manifest();
        manifest.schema_version = 1;
        manifest.slots.insert(0, info.clone());
        if manifest.slots.len() > MAX_RECOVERY_SLOTS {
            let evicted = manifest.slots.split_off(MAX_RECOVERY_SLOTS);
            for old in evicted {
                self.remove_slot_files(&old.file_name);
            }
        }
        self.write_manifest(&manifest)?;
        Ok(info)
    }

    pub fn latest_checkpoint(&self) -> Result<Option<RecoverySlotInfo>, StorageError> {
        let manifest = self.read_manifest();
        for slot in manifest.slots {
            if self.dir.join(&slot.file_name).is_file() {
                return Ok(Some(slot));
            }
        }
        Ok(None)
    }

    pub fn load_checkpoint(
        &self,
        slot_id: Option<&str>,
    ) -> Result<(RecoverySlotInfo, ScriptDocument), StorageError> {
        let manifest = self.read_manifest();
        let candidates: Vec<RecoverySlotInfo> = match slot_id {
            Some(target_id) => {
                let mut ordered = Vec::new();
                if let Some(pos) = manifest.slots.iter().position(|s| s.slot_id == target_id) {
                    ordered.push(manifest.slots[pos].clone());
                }
                for s in manifest.slots {
                    if s.slot_id != target_id {
                        ordered.push(s);
                    }
                }
                ordered
            }
            None => manifest.slots,
        };

        for slot in candidates {
            let path = self.dir.join(&slot.file_name);
            if !path.is_file() {
                continue;
            }
            if let Ok(store) = ProjectStore::open_existing(&path) {
                if let Ok(doc) = store.load_document() {
                    return Ok((slot, doc));
                }
            }
        }

        Err(StorageError::NotFound(
            "no valid recovery checkpoint found".into(),
        ))
    }

    pub fn clear_all(&self) -> Result<(), StorageError> {
        let manifest = self.read_manifest();
        for slot in manifest.slots {
            self.remove_slot_files(&slot.file_name);
        }
        let _ = fs::remove_file(self.manifest_path());
        let _ = fs::remove_file(self.dir.join("recovery.json.tmp"));
        if let Ok(entries) = fs::read_dir(&self.dir) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if name.starts_with("slot-") && name.contains(".fdrst") {
                    let _ = fs::remove_file(entry.path());
                }
            }
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SnapshotMeta {
    pub id: String,
    pub label: String,
    pub created_at_utc: String,
}

pub struct ProjectStore {
    conn: Connection,
}

impl ProjectStore {
    pub fn open(path: impl AsRef<Path>) -> Result<Self, StorageError> {
        let conn = Connection::open(path)?;
        let store = Self { conn };
        store.init_schema()?;
        Ok(store)
    }

    pub fn open_existing(path: impl AsRef<Path>) -> Result<Self, StorageError> {
        let path = path.as_ref();
        if !path.exists() {
            return Err(StorageError::NotFound(format!(
                "project file not found: {}",
                path.display()
            )));
        }
        let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
        conn.execute_batch(
            "PRAGMA foreign_keys = ON;
             PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;",
        )?;
        let has_meta: Option<String> = conn
            .query_row(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'project_meta'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        if has_meta.is_none() {
            return Err(StorageError::NotFound(format!(
                "project_meta table not found in {}",
                path.display()
            )));
        }
        let store = Self { conn };
        store.migrate_schema()?;
        Ok(store)
    }

    pub fn open_in_memory() -> Result<Self, StorageError> {
        let conn = Connection::open_in_memory()?;
        let store = Self { conn };
        store.init_schema()?;
        Ok(store)
    }

    fn table_columns(&self, table: &str) -> Result<HashSet<String>, StorageError> {
        let sql = match table {
            "project_meta" => "PRAGMA table_info(project_meta)",
            "script_blocks" => "PRAGMA table_info(script_blocks)",
            _ => {
                return Err(StorageError::InvalidData(format!(
                    "unsupported table for schema inspection: {table}"
                )))
            }
        };
        let mut stmt = self.conn.prepare(sql)?;
        let rows = stmt.query_map([], |row| row.get::<_, String>(1))?;
        let mut cols = HashSet::new();
        for row in rows {
            cols.insert(row?);
        }
        Ok(cols)
    }

    fn migrate_schema(&self) -> Result<(), StorageError> {
        let meta_cols = self.table_columns("project_meta")?;
        if !meta_cols.contains("script_direction") {
            self.conn.execute_batch(
                "ALTER TABLE project_meta ADD COLUMN script_direction TEXT NOT NULL DEFAULT 'rtl';",
            )?;
        }
        if !meta_cols.contains("template_id") {
            self.conn.execute_batch(
                "ALTER TABLE project_meta ADD COLUMN template_id TEXT NOT NULL DEFAULT 'final_draft_rtl_block';",
            )?;
        }
        if !meta_cols.contains("template_json") {
            self.conn
                .execute_batch("ALTER TABLE project_meta ADD COLUMN template_json TEXT;")?;
        }
        if !meta_cols.contains("cast_list") {
            self.conn
                .execute_batch("ALTER TABLE project_meta ADD COLUMN cast_list TEXT;")?;
        }
        if !meta_cols.contains("notes") {
            self.conn
                .execute_batch("ALTER TABLE project_meta ADD COLUMN notes TEXT;")?;
        }
        if !meta_cols.contains("notes_json") {
            self.conn
                .execute_batch("ALTER TABLE project_meta ADD COLUMN notes_json TEXT;")?;
        }
        if !meta_cols.contains("revisions_json") {
            self.conn
                .execute_batch("ALTER TABLE project_meta ADD COLUMN revisions_json TEXT;")?;
        }
        if !meta_cols.contains("active_revision_id") {
            self.conn
                .execute_batch("ALTER TABLE project_meta ADD COLUMN active_revision_id TEXT;")?;
        }
        if !meta_cols.contains("scenes_locked") {
            self.conn.execute_batch(
                "ALTER TABLE project_meta ADD COLUMN scenes_locked INTEGER NOT NULL DEFAULT 0;",
            )?;
        }
        if !meta_cols.contains("tags_json") {
            self.conn
                .execute_batch("ALTER TABLE project_meta ADD COLUMN tags_json TEXT;")?;
        }
        if !meta_cols.contains("tag_categories_json") {
            self.conn
                .execute_batch("ALTER TABLE project_meta ADD COLUMN tag_categories_json TEXT;")?;
        }
        if !meta_cols.contains("continuation_config_json") {
            self.conn.execute_batch(
                "ALTER TABLE project_meta ADD COLUMN continuation_config_json TEXT;",
            )?;
        }

        let block_cols = self.table_columns("script_blocks")?;
        if !block_cols.contains("dir") {
            self.conn
                .execute_batch("ALTER TABLE script_blocks ADD COLUMN dir TEXT;")?;
        }
        if !block_cols.contains("spans_json") {
            self.conn
                .execute_batch("ALTER TABLE script_blocks ADD COLUMN spans_json TEXT;")?;
        }
        if !block_cols.contains("omitted") {
            self.conn.execute_batch(
                "ALTER TABLE script_blocks ADD COLUMN omitted INTEGER NOT NULL DEFAULT 0;",
            )?;
        }
        if !block_cols.contains("revision_id") {
            self.conn
                .execute_batch("ALTER TABLE script_blocks ADD COLUMN revision_id TEXT;")?;
        }
        if !block_cols.contains("alternates_json") {
            self.conn
                .execute_batch("ALTER TABLE script_blocks ADD COLUMN alternates_json TEXT;")?;
        }
        if !block_cols.contains("active_alternate_index") {
            self.conn.execute_batch(
                "ALTER TABLE script_blocks ADD COLUMN active_alternate_index INTEGER;",
            )?;
        }
        if !block_cols.contains("cheat_level") {
            self.conn
                .execute_batch("ALTER TABLE script_blocks ADD COLUMN cheat_level INTEGER;")?;
        }
        if !block_cols.contains("bookmark_label") {
            self.conn
                .execute_batch("ALTER TABLE script_blocks ADD COLUMN bookmark_label TEXT;")?;
        }

        self.conn.execute(
            "UPDATE project_meta
             SET template_id = CASE
                 WHEN layout_style = 'iranian_classic_inline' AND template_id = 'final_draft_rtl_block'
                 THEN 'iranian_classic_inline'
                 ELSE template_id
             END,
             schema_version = ?1
             WHERE id = 1 AND schema_version < ?1",
            params![SCHEMA_VERSION],
        )?;

        Ok(())
    }

    fn init_schema(&self) -> Result<(), StorageError> {
        self.conn.execute_batch(
            "PRAGMA foreign_keys = ON;
             PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;

             CREATE TABLE IF NOT EXISTS project_meta (
                 id INTEGER PRIMARY KEY CHECK (id = 1),
                 schema_version INTEGER NOT NULL,
                 doc_id TEXT NOT NULL,
                 mode TEXT NOT NULL,
                 layout_style TEXT NOT NULL,
                 font_preset TEXT NOT NULL,
                 paper_size TEXT NOT NULL,
                 watermark_text TEXT,
                 title TEXT NOT NULL,
                 subtitle TEXT,
                 author TEXT NOT NULL,
                 adaptor_or_translator TEXT,
                 contact TEXT,
                 draft_date TEXT,
                 copyright_note TEXT,
                 updated_at_utc TEXT NOT NULL,
                 script_direction TEXT NOT NULL DEFAULT 'rtl',
                 template_id TEXT NOT NULL DEFAULT 'final_draft_rtl_block',
                 template_json TEXT,
                 cast_list TEXT,
                 notes TEXT,
                 notes_json TEXT,
                 revisions_json TEXT,
                 active_revision_id TEXT,
                 scenes_locked INTEGER NOT NULL DEFAULT 0,
                 tags_json TEXT,
                 tag_categories_json TEXT,
                 continuation_config_json TEXT
             );

             CREATE TABLE IF NOT EXISTS script_blocks (
                 position INTEGER PRIMARY KEY,
                 id TEXT NOT NULL,
                 kind TEXT NOT NULL,
                 text TEXT NOT NULL,
                 scene_number TEXT,
                 synopsis TEXT,
                 color_tag TEXT,
                 dual_json TEXT,
                 dir TEXT,
                 spans_json TEXT,
                 omitted INTEGER NOT NULL DEFAULT 0,
                 revision_id TEXT,
                 alternates_json TEXT,
                 active_alternate_index INTEGER,
                 cheat_level INTEGER,
                 bookmark_label TEXT
             );

             CREATE TABLE IF NOT EXISTS beat_cards (
                 position INTEGER PRIMARY KEY,
                 id TEXT NOT NULL,
                 title TEXT NOT NULL,
                 body TEXT NOT NULL,
                 act_lane INTEGER NOT NULL,
                 x REAL NOT NULL,
                 y REAL NOT NULL,
                 color TEXT NOT NULL,
                 linked_scene_id TEXT
             );

             CREATE TABLE IF NOT EXISTS smart_type_entries (
                 position INTEGER PRIMARY KEY,
                 category TEXT NOT NULL,
                 value TEXT NOT NULL
             );

             CREATE TABLE IF NOT EXISTS snapshots (
                 id TEXT PRIMARY KEY,
                 label TEXT NOT NULL,
                 created_at_utc TEXT NOT NULL,
                 payload_json TEXT NOT NULL
             );",
        )?;
        self.migrate_schema()?;
        Ok(())
    }

    pub fn save_document(&mut self, doc: &ScriptDocument) -> Result<(), StorageError> {
        let tx = self.conn.transaction()?;
        save_document_in_tx(&tx, doc)?;
        tx.commit()?;
        Ok(())
    }

    pub fn load_document(&self) -> Result<ScriptDocument, StorageError> {
        load_document_in_conn(&self.conn)
    }

    pub fn create_snapshot(
        &mut self,
        label: &str,
        doc: &ScriptDocument,
    ) -> Result<SnapshotMeta, StorageError> {
        let tx = self.conn.transaction()?;
        let meta = insert_snapshot_in_tx(&tx, label, doc)?;
        tx.commit()?;
        Ok(meta)
    }

    pub fn list_snapshots(&self) -> Result<Vec<SnapshotMeta>, StorageError> {
        let mut stmt = self.conn.prepare(
            "SELECT id, label, created_at_utc
             FROM snapshots
             ORDER BY rowid DESC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(SnapshotMeta {
                id: row.get(0)?,
                label: row.get(1)?,
                created_at_utc: row.get(2)?,
            })
        })?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row?);
        }
        Ok(out)
    }

    pub fn load_snapshot_document(&self, snapshot_id: &str) -> Result<ScriptDocument, StorageError> {
        let payload: String = self
            .conn
            .query_row(
                "SELECT payload_json FROM snapshots WHERE id = ?1",
                params![snapshot_id],
                |row| row.get(0),
            )
            .optional()?
            .ok_or_else(|| StorageError::NotFound(format!("snapshot not found: {snapshot_id}")))?;
        Ok(serde_json::from_str(&payload)?)
    }

    pub fn restore_snapshot(&mut self, snapshot_id: &str) -> Result<ScriptDocument, StorageError> {
        let tx = self.conn.transaction()?;
        let payload: String = tx
            .query_row(
                "SELECT payload_json FROM snapshots WHERE id = ?1",
                params![snapshot_id],
                |row| row.get(0),
            )
            .optional()?
            .ok_or_else(|| StorageError::NotFound(format!("snapshot not found: {snapshot_id}")))?;

        let restored: ScriptDocument = serde_json::from_str(&payload)?;

        // Save a pre-restore safety snapshot of the active document if one exists.
        match load_document_in_conn(&tx) {
            Ok(current) => {
                insert_snapshot_in_tx(&tx, "پیش‌بازگردانی خودکار (Pre-restore safety)", &current)?;
            }
            Err(StorageError::NotFound(_)) => {}
            Err(e) => return Err(e),
        }

        save_document_in_tx(&tx, &restored)?;
        tx.commit()?;
        Ok(restored)
    }
}

fn save_document_in_tx(tx: &Transaction<'_>, doc: &ScriptDocument) -> Result<(), StorageError> {
    let updated_at = Utc::now().to_rfc3339();
    let template_json = doc
        .custom_template
        .as_ref()
        .map(serde_json::to_string)
        .transpose()?;
    let notes_json = if doc.notes.is_empty() {
        None
    } else {
        Some(serde_json::to_string(&doc.notes)?)
    };
    let revisions_json = if doc.revisions.is_empty() {
        None
    } else {
        Some(serde_json::to_string(&doc.revisions)?)
    };
    let tags_json = if doc.tags.is_empty() {
        None
    } else {
        Some(serde_json::to_string(&doc.tags)?)
    };
    let tag_categories_json = doc
        .tag_categories
        .as_ref()
        .map(serde_json::to_string)
        .transpose()?;
    let continuation_config_json = doc
        .continuation_config
        .as_ref()
        .map(serde_json::to_string)
        .transpose()?;

    tx.execute(
        "INSERT INTO project_meta (
             id, schema_version, doc_id, mode, layout_style, font_preset, paper_size,
             watermark_text, title, subtitle, author, adaptor_or_translator, contact,
             draft_date, copyright_note, updated_at_utc,
             script_direction, template_id, template_json, cast_list, notes,
             notes_json, revisions_json, active_revision_id, scenes_locked,
             tags_json, tag_categories_json, continuation_config_json
         ) VALUES (
             1, ?1, ?2, ?3, ?4, ?5, ?6,
             ?7, ?8, ?9, ?10, ?11, ?12,
             ?13, ?14, ?15,
             ?16, ?17, ?18, ?19, ?20,
             ?21, ?22, ?23, ?24,
             ?25, ?26, ?27
         )
         ON CONFLICT(id) DO UPDATE SET
             schema_version = excluded.schema_version,
             doc_id = excluded.doc_id,
             mode = excluded.mode,
             layout_style = excluded.layout_style,
             font_preset = excluded.font_preset,
             paper_size = excluded.paper_size,
             watermark_text = excluded.watermark_text,
             title = excluded.title,
             subtitle = excluded.subtitle,
             author = excluded.author,
             adaptor_or_translator = excluded.adaptor_or_translator,
             contact = excluded.contact,
             draft_date = excluded.draft_date,
             copyright_note = excluded.copyright_note,
             updated_at_utc = excluded.updated_at_utc,
             script_direction = excluded.script_direction,
             template_id = excluded.template_id,
             template_json = excluded.template_json,
             cast_list = excluded.cast_list,
             notes = excluded.notes,
             notes_json = excluded.notes_json,
             revisions_json = excluded.revisions_json,
             active_revision_id = excluded.active_revision_id,
             scenes_locked = excluded.scenes_locked,
             tags_json = excluded.tags_json,
             tag_categories_json = excluded.tag_categories_json,
             continuation_config_json = excluded.continuation_config_json",
        params![
            SCHEMA_VERSION,
            doc.id,
            doc.mode.as_str(),
            doc.layout_style.as_str(),
            doc.font_preset,
            doc.paper_size.as_str(),
            doc.watermark_text,
            doc.title_page.title,
            doc.title_page.subtitle,
            doc.title_page.author,
            doc.title_page.adaptor_or_translator,
            doc.title_page.contact,
            doc.title_page.draft_date,
            doc.title_page.copyright_note,
            updated_at,
            doc.script_direction.as_str(),
            doc.template_id,
            template_json,
            doc.title_page.cast_list,
            doc.title_page.notes,
            notes_json,
            revisions_json,
            doc.active_revision_id,
            i64::from(doc.scenes_locked),
            tags_json,
            tag_categories_json,
            continuation_config_json,
        ],
    )?;

    // Incremental block upsert: update/insert rows at each position and prune only trailing rows.
    let block_count = doc.blocks.len() as i64;
    tx.execute(
        "DELETE FROM script_blocks WHERE position >= ?1",
        params![block_count],
    )?;
    {
        let mut stmt = tx.prepare(
            "INSERT INTO script_blocks (
                 position, id, kind, text, scene_number, synopsis, color_tag, dual_json,
                 dir, spans_json, omitted, revision_id, alternates_json,
                 active_alternate_index, cheat_level, bookmark_label
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)
             ON CONFLICT(position) DO UPDATE SET
                 id = excluded.id,
                 kind = excluded.kind,
                 text = excluded.text,
                 scene_number = excluded.scene_number,
                 synopsis = excluded.synopsis,
                 color_tag = excluded.color_tag,
                 dual_json = excluded.dual_json,
                 dir = excluded.dir,
                 spans_json = excluded.spans_json,
                 omitted = excluded.omitted,
                 revision_id = excluded.revision_id,
                 alternates_json = excluded.alternates_json,
                 active_alternate_index = excluded.active_alternate_index,
                 cheat_level = excluded.cheat_level,
                 bookmark_label = excluded.bookmark_label
             WHERE
                 script_blocks.id IS NOT excluded.id OR
                 script_blocks.kind IS NOT excluded.kind OR
                 script_blocks.text IS NOT excluded.text OR
                 script_blocks.scene_number IS NOT excluded.scene_number OR
                 script_blocks.synopsis IS NOT excluded.synopsis OR
                 script_blocks.color_tag IS NOT excluded.color_tag OR
                 script_blocks.dual_json IS NOT excluded.dual_json OR
                 script_blocks.dir IS NOT excluded.dir OR
                 script_blocks.spans_json IS NOT excluded.spans_json OR
                 script_blocks.omitted IS NOT excluded.omitted OR
                 script_blocks.revision_id IS NOT excluded.revision_id OR
                 script_blocks.alternates_json IS NOT excluded.alternates_json OR
                 script_blocks.active_alternate_index IS NOT excluded.active_alternate_index OR
                 script_blocks.cheat_level IS NOT excluded.cheat_level OR
                 script_blocks.bookmark_label IS NOT excluded.bookmark_label",
        )?;
        for (pos, block) in doc.blocks.iter().enumerate() {
            let dual_json = block
                .dual_columns
                .as_ref()
                .map(serde_json::to_string)
                .transpose()?;
            let dir_str = block.dir.map(|d| d.as_str().to_string());
            let spans_json = block
                .spans
                .as_ref()
                .map(serde_json::to_string)
                .transpose()?;
            let alternates_json = block
                .alternates
                .as_ref()
                .map(serde_json::to_string)
                .transpose()?;
            let active_alt_i64 = block.active_alternate_index.map(|idx| idx as i64);
            let cheat_level_i64 = block.cheat_level.map(i64::from);
            stmt.execute(params![
                pos as i64,
                block.id,
                kind_to_str(block.kind),
                block.text,
                block.scene_number,
                block.synopsis,
                block.color_tag,
                dual_json,
                dir_str,
                spans_json,
                i64::from(block.omitted),
                block.revision_id,
                alternates_json,
                active_alt_i64,
                cheat_level_i64,
                block.bookmark_label,
            ])?;
        }
    }

    // Incremental beat_cards upsert: update/insert changed positions and prune only trailing rows.
    let beat_count = doc.beats.len() as i64;
    tx.execute(
        "DELETE FROM beat_cards WHERE position >= ?1",
        params![beat_count],
    )?;
    {
        let mut stmt = tx.prepare(
            "INSERT INTO beat_cards (
                 position, id, title, body, act_lane, x, y, color, linked_scene_id
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT(position) DO UPDATE SET
                 id = excluded.id,
                 title = excluded.title,
                 body = excluded.body,
                 act_lane = excluded.act_lane,
                 x = excluded.x,
                 y = excluded.y,
                 color = excluded.color,
                 linked_scene_id = excluded.linked_scene_id
             WHERE
                 beat_cards.id IS NOT excluded.id OR
                 beat_cards.title IS NOT excluded.title OR
                 beat_cards.body IS NOT excluded.body OR
                 beat_cards.act_lane IS NOT excluded.act_lane OR
                 beat_cards.x IS NOT excluded.x OR
                 beat_cards.y IS NOT excluded.y OR
                 beat_cards.color IS NOT excluded.color OR
                 beat_cards.linked_scene_id IS NOT excluded.linked_scene_id",
        )?;
        for (pos, beat) in doc.beats.iter().enumerate() {
            stmt.execute(params![
                pos as i64,
                beat.id,
                beat.title,
                beat.body,
                i64::from(beat.act_lane),
                f64::from(beat.x),
                f64::from(beat.y),
                beat.color,
                beat.linked_scene_id,
            ])?;
        }
    }

    // Incremental smart_type_entries upsert: update/insert changed positions and prune only trailing rows.
    let smart_count = doc.custom_smart_type.len() as i64;
    tx.execute(
        "DELETE FROM smart_type_entries WHERE position >= ?1",
        params![smart_count],
    )?;
    {
        let mut stmt = tx.prepare(
            "INSERT INTO smart_type_entries (position, category, value)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(position) DO UPDATE SET
                 category = excluded.category,
                 value = excluded.value
             WHERE
                 smart_type_entries.category IS NOT excluded.category OR
                 smart_type_entries.value IS NOT excluded.value",
        )?;
        for (pos, (category, value)) in doc.custom_smart_type.iter().enumerate() {
            stmt.execute(params![pos as i64, category, value])?;
        }
    }

    Ok(())
}

struct LoadedMetaRow {
    doc_id: String,
    mode_s: String,
    layout_s: String,
    font_preset: String,
    paper_s: String,
    watermark_text: Option<String>,
    title_page: TitlePage,
    dir_s: String,
    template_id: String,
    template_json: Option<String>,
    notes_json: Option<String>,
    revisions_json: Option<String>,
    active_revision_id: Option<String>,
    scenes_locked: bool,
    tags_json: Option<String>,
    tag_categories_json: Option<String>,
    continuation_config_json: Option<String>,
}

struct LoadedBlockRow {
    id: String,
    kind_s: String,
    text: String,
    scene_number: Option<String>,
    synopsis: Option<String>,
    color_tag: Option<String>,
    dual_json: Option<String>,
    block_dir_s: Option<String>,
    spans_json: Option<String>,
    omitted: bool,
    revision_id: Option<String>,
    alternates_json: Option<String>,
    active_alternate_index: Option<i64>,
    cheat_level: Option<i64>,
    bookmark_label: Option<String>,
}

fn load_document_in_conn(conn: &Connection) -> Result<ScriptDocument, StorageError> {
    let meta = conn
        .query_row(
            "SELECT doc_id, mode, layout_style, font_preset, paper_size, watermark_text,
                    title, subtitle, author, adaptor_or_translator, contact, draft_date,
                    copyright_note, script_direction, template_id, template_json,
                    cast_list, notes, notes_json, revisions_json, active_revision_id,
                    scenes_locked, tags_json, tag_categories_json, continuation_config_json
             FROM project_meta
             WHERE id = 1",
            [],
            |row| {
                Ok(LoadedMetaRow {
                    doc_id: row.get(0)?,
                    mode_s: row.get(1)?,
                    layout_s: row.get(2)?,
                    font_preset: row.get(3)?,
                    paper_s: row.get(4)?,
                    watermark_text: row.get(5)?,
                    title_page: TitlePage {
                        title: row.get(6)?,
                        subtitle: row.get(7)?,
                        author: row.get(8)?,
                        adaptor_or_translator: row.get(9)?,
                        contact: row.get(10)?,
                        draft_date: row.get(11)?,
                        copyright_note: row.get(12)?,
                        cast_list: row.get(16)?,
                        notes: row.get(17)?,
                    },
                    dir_s: row.get(13)?,
                    template_id: row.get(14)?,
                    template_json: row.get(15)?,
                    notes_json: row.get(18)?,
                    revisions_json: row.get(19)?,
                    active_revision_id: row.get(20)?,
                    scenes_locked: row.get::<_, i64>(21)? != 0,
                    tags_json: row.get(22)?,
                    tag_categories_json: row.get(23)?,
                    continuation_config_json: row.get(24)?,
                })
            },
        )
        .optional()?
        .ok_or_else(|| StorageError::NotFound("project_meta row not found".into()))?;

    let mode = ScriptMode::parse_str(&meta.mode_s)
        .ok_or_else(|| StorageError::InvalidData(format!("unknown mode: {}", meta.mode_s)))?;
    let layout_style = LayoutStyle::parse_str(&meta.layout_s).ok_or_else(|| {
        StorageError::InvalidData(format!("unknown layout_style: {}", meta.layout_s))
    })?;
    let paper_size = PaperSize::parse_str(&meta.paper_s).ok_or_else(|| {
        StorageError::InvalidData(format!("unknown paper_size: {}", meta.paper_s))
    })?;
    let script_direction = ScriptDirection::parse_str(&meta.dir_s).ok_or_else(|| {
        StorageError::InvalidData(format!("unknown script_direction: {}", meta.dir_s))
    })?;
    let template_id = if meta.template_id.trim().is_empty() {
        default_template_id_for_layout(layout_style).to_string()
    } else {
        meta.template_id
    };
    let custom_template = meta
        .template_json
        .as_deref()
        .map(serde_json::from_str)
        .transpose()?;
    let notes = meta
        .notes_json
        .as_deref()
        .map(serde_json::from_str)
        .transpose()?
        .unwrap_or_default();
    let revisions = meta
        .revisions_json
        .as_deref()
        .map(serde_json::from_str)
        .transpose()?
        .unwrap_or_default();
    let tags = meta
        .tags_json
        .as_deref()
        .map(serde_json::from_str)
        .transpose()?
        .unwrap_or_default();
    let tag_categories = meta
        .tag_categories_json
        .as_deref()
        .map(serde_json::from_str)
        .transpose()?;
    let continuation_config = meta
        .continuation_config_json
        .as_deref()
        .map(serde_json::from_str)
        .transpose()?;

    let mut blocks = Vec::new();
    {
        let mut stmt = conn.prepare(
            "SELECT id, kind, text, scene_number, synopsis, color_tag, dual_json, dir, spans_json,
                    omitted, revision_id, alternates_json, active_alternate_index, cheat_level,
                    bookmark_label
             FROM script_blocks
             ORDER BY position ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(LoadedBlockRow {
                id: row.get(0)?,
                kind_s: row.get(1)?,
                text: row.get(2)?,
                scene_number: row.get(3)?,
                synopsis: row.get(4)?,
                color_tag: row.get(5)?,
                dual_json: row.get(6)?,
                block_dir_s: row.get(7)?,
                spans_json: row.get(8)?,
                omitted: row.get::<_, i64>(9)? != 0,
                revision_id: row.get(10)?,
                alternates_json: row.get(11)?,
                active_alternate_index: row.get(12)?,
                cheat_level: row.get(13)?,
                bookmark_label: row.get(14)?,
            })
        })?;
        for row in rows {
            let b = row?;
            let kind = kind_from_str(&b.kind_s)?;
            let dual_columns = b
                .dual_json
                .as_deref()
                .map(serde_json::from_str)
                .transpose()?;
            let dir = b
                .block_dir_s
                .as_deref()
                .map(|s| {
                    BlockDirection::parse_str(s).ok_or_else(|| {
                        StorageError::InvalidData(format!("unknown block dir: {s}"))
                    })
                })
                .transpose()?;
            let spans = b
                .spans_json
                .as_deref()
                .map(serde_json::from_str)
                .transpose()?;
            let alternates = b
                .alternates_json
                .as_deref()
                .map(serde_json::from_str)
                .transpose()?;
            let active_alternate_index = b
                .active_alternate_index
                .map(|v| {
                    usize::try_from(v).map_err(|_| {
                        StorageError::InvalidData(format!("invalid active_alternate_index: {v}"))
                    })
                })
                .transpose()?;
            let cheat_level = b
                .cheat_level
                .map(|v| {
                    i8::try_from(v).map_err(|_| {
                        StorageError::InvalidData(format!("invalid cheat_level: {v}"))
                    })
                })
                .transpose()?;
            blocks.push(ScriptBlock {
                id: b.id,
                kind,
                text: b.text,
                scene_number: b.scene_number,
                synopsis: b.synopsis,
                color_tag: b.color_tag,
                dual_columns,
                dir,
                spans,
                omitted: b.omitted,
                revision_id: b.revision_id,
                alternates,
                active_alternate_index,
                cheat_level,
                bookmark_label: b.bookmark_label,
            });
        }
    }

    let mut beats = Vec::new();
    {
        let mut stmt = conn.prepare(
            "SELECT id, title, body, act_lane, x, y, color, linked_scene_id
             FROM beat_cards
             ORDER BY position ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, i64>(3)?,
                row.get::<_, f64>(4)?,
                row.get::<_, f64>(5)?,
                row.get::<_, String>(6)?,
                row.get::<_, Option<String>>(7)?,
            ))
        })?;
        for row in rows {
            let (id, title, body, act_lane, x, y, color, linked_scene_id) = row?;
            let lane = u8::try_from(act_lane)
                .map_err(|_| StorageError::InvalidData(format!("invalid act_lane: {act_lane}")))?;
            beats.push(BeatCard {
                id,
                title,
                body,
                act_lane: lane,
                x: x as f32,
                y: y as f32,
                color,
                linked_scene_id,
            });
        }
    }

    let mut custom_smart_type = Vec::new();
    {
        let mut stmt = conn.prepare(
            "SELECT category, value
             FROM smart_type_entries
             ORDER BY position ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?;
        for row in rows {
            custom_smart_type.push(row?);
        }
    }

    Ok(ScriptDocument {
        id: meta.doc_id,
        mode,
        layout_style,
        font_preset: meta.font_preset,
        paper_size,
        watermark_text: meta.watermark_text,
        title_page: meta.title_page,
        blocks,
        beats,
        custom_smart_type,
        script_direction,
        template_id,
        custom_template,
        notes,
        revisions,
        active_revision_id: meta.active_revision_id,
        scenes_locked: meta.scenes_locked,
        tags,
        tag_categories,
        continuation_config,
    })
}

fn insert_snapshot_in_tx(
    tx: &Transaction<'_>,
    label: &str,
    doc: &ScriptDocument,
) -> Result<SnapshotMeta, StorageError> {
    let id = Uuid::new_v4().to_string();
    let created_at_utc = Utc::now().to_rfc3339();
    let payload_json = serde_json::to_string(doc)?;

    tx.execute(
        "INSERT INTO snapshots (id, label, created_at_utc, payload_json)
         VALUES (?1, ?2, ?3, ?4)",
        params![id, label, created_at_utc, payload_json],
    )?;
    tx.execute(
        "DELETE FROM snapshots
         WHERE rowid NOT IN (
             SELECT rowid FROM snapshots ORDER BY rowid DESC LIMIT ?1
         )",
        params![MAX_SNAPSHOTS as i64],
    )?;

    Ok(SnapshotMeta {
        id,
        label: label.to_string(),
        created_at_utc,
    })
}

fn kind_to_str(kind: ElementKind) -> &'static str {
    match kind {
        ElementKind::ActHeading => "act_heading",
        ElementKind::SceneHeading => "scene_heading",
        ElementKind::Action => "action",
        ElementKind::Character => "character",
        ElementKind::Parenthetical => "parenthetical",
        ElementKind::Dialogue => "dialogue",
        ElementKind::DualDialogue => "dual_dialogue",
        ElementKind::StageDirection => "stage_direction",
        ElementKind::Transition => "transition",
        ElementKind::Shot => "shot",
        ElementKind::GhostBeat => "ghost_beat",
    }
}

fn kind_from_str(s: &str) -> Result<ElementKind, StorageError> {
    match s {
        "act_heading" => Ok(ElementKind::ActHeading),
        "scene_heading" => Ok(ElementKind::SceneHeading),
        "action" => Ok(ElementKind::Action),
        "character" => Ok(ElementKind::Character),
        "parenthetical" => Ok(ElementKind::Parenthetical),
        "dialogue" => Ok(ElementKind::Dialogue),
        "dual_dialogue" => Ok(ElementKind::DualDialogue),
        "stage_direction" => Ok(ElementKind::StageDirection),
        "transition" => Ok(ElementKind::Transition),
        "shot" => Ok(ElementKind::Shot),
        "ghost_beat" => Ok(ElementKind::GhostBeat),
        other => Err(StorageError::InvalidData(format!("unknown kind: {other}"))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{InlineMark, TemplateDefinition, TextSpan};

    fn sample_doc() -> ScriptDocument {
        ScriptDocument {
            id: "doc-phase2".into(),
            mode: ScriptMode::StagePlay,
            layout_style: LayoutStyle::IranianClassicInline,
            font_preset: "parastoo".into(),
            paper_size: PaperSize::A4,
            watermark_text: Some("نسخه بازبینی".into()),
            title_page: TitlePage {
                title: "کافه نادری".into(),
                subtitle: Some("نمایشنامه در دو پرده".into()),
                author: "سارا مرادی".into(),
                adaptor_or_translator: Some("علی رضایی".into()),
                contact: Some("contact@example.ir".into()),
                draft_date: Some("2026-12-22".into()),
                copyright_note: Some("© ۱۴۰۵".into()),
                cast_list: None,
                notes: None,
            },
            blocks: vec![
                ScriptBlock {
                    id: "b1".into(),
                    kind: ElementKind::ActHeading,
                    text: "پرده اول".into(),
                    ..Default::default()
                },
                ScriptBlock {
                    id: "b2".into(),
                    kind: ElementKind::SceneHeading,
                    text: "داخلی. کافه نادری - شب".into(),
                    scene_number: Some("۱".into()),
                    synopsis: Some("آغاز دیدار".into()),
                    color_tag: Some("brass".into()),
                    ..Default::default()
                },
                ScriptBlock {
                    id: "b3".into(),
                    kind: ElementKind::DualDialogue,
                    text: String::new(),
                    dual_columns: Some(Box::new((
                        vec![
                            ScriptBlock {
                                id: "b3l1".into(),
                                kind: ElementKind::Character,
                                text: "سارا".into(),
                                ..Default::default()
                            },
                            ScriptBlock {
                                id: "b3l2".into(),
                                kind: ElementKind::Dialogue,
                                text: "«باید همین الان برویم.»".into(),
                                ..Default::default()
                            },
                        ],
                        vec![
                            ScriptBlock {
                                id: "b3r1".into(),
                                kind: ElementKind::Character,
                                text: "رضا".into(),
                                ..Default::default()
                            },
                            ScriptBlock {
                                id: "b3r2".into(),
                                kind: ElementKind::Dialogue,
                                text: "صبر کن، هنوز زود است.".into(),
                                ..Default::default()
                            },
                        ],
                    ))),
                    ..Default::default()
                },
            ],
            beats: vec![BeatCard {
                id: "bt1".into(),
                title: "نقطه عطف".into(),
                body: "افشای راز".into(),
                act_lane: 2,
                x: 42.5,
                y: 88.0,
                color: "crimson".into(),
                linked_scene_id: Some("b2".into()),
            }],
            custom_smart_type: vec![
                ("character".into(), "کافه‌چی".into()),
                ("location".into(), "کافه نادری".into()),
            ],
            script_direction: ScriptDirection::Rtl,
            template_id: "iranian_classic_inline".into(),
            custom_template: None,
            ..Default::default()
        }
    }

    #[test]
    fn round_trip_in_memory_and_on_disk_fdrst() {
        let doc = sample_doc();

        let mut mem = ProjectStore::open_in_memory().expect("open in memory");
        mem.save_document(&doc).expect("save mem");
        assert_eq!(mem.load_document().expect("load mem"), doc);

        let path = std::env::temp_dir().join(format!("farsi_draft_{}.fdrst", Uuid::new_v4()));
        {
            let mut disk = ProjectStore::open(&path).expect("open disk");
            disk.save_document(&doc).expect("save disk");
        }
        {
            let disk = ProjectStore::open(&path).expect("reopen disk");
            assert_eq!(disk.load_document().expect("reload disk"), doc);
        }
        // Single-file portability: no lingering WAL/SHM sidecars.
        assert!(!path.with_extension("fdrst-wal").exists());
        assert!(!path.with_extension("fdrst-shm").exists());
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn v2_round_trip_preserves_template_direction_spans_and_cast_notes() {
        let mut doc = sample_doc();
        doc.script_direction = ScriptDirection::Ltr;
        doc.template_id = "documentary_multilingual".into();
        let mut custom = TemplateDefinition::builtin_by_id("documentary_multilingual").unwrap();
        custom.is_builtin = false;
        custom.id = "custom-doc".into();
        custom.stage_direction.font_size_pt = 9.0;
        doc.custom_template = Some(custom);
        doc.title_page.cast_list = Some("سارا: بازیگر ۱\nJohn: Narrator".into());
        doc.title_page.notes = Some("یادداشت کارگردان".into());
        doc.blocks[1].dir = Some(BlockDirection::Ltr);
        doc.blocks[1].spans = Some(vec![
            TextSpan {
                text: "Hello ".into(),
                marks: vec![InlineMark::Bold],
            },
            TextSpan {
                text: "(quietly)".into(),
                marks: vec![InlineMark::InlineParenthetical, InlineMark::Italic],
            },
        ]);

        let mut store = ProjectStore::open_in_memory().expect("open");
        store.save_document(&doc).expect("save v2");
        let loaded = store.load_document().expect("load v2");
        assert_eq!(loaded, doc);
    }

    #[test]
    fn migrates_v1_database_to_v2_cleanly_and_idempotently() {
        let path = std::env::temp_dir().join(format!("farsi_v1_mig_{}.fdrst", Uuid::new_v4()));
        {
            let conn = Connection::open(&path).expect("create v1");
            conn.execute_batch(
                "CREATE TABLE project_meta (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    schema_version INTEGER NOT NULL,
                    doc_id TEXT NOT NULL,
                    mode TEXT NOT NULL,
                    layout_style TEXT NOT NULL,
                    font_preset TEXT NOT NULL,
                    paper_size TEXT NOT NULL,
                    watermark_text TEXT,
                    title TEXT NOT NULL,
                    subtitle TEXT,
                    author TEXT NOT NULL,
                    adaptor_or_translator TEXT,
                    contact TEXT,
                    draft_date TEXT,
                    copyright_note TEXT,
                    updated_at_utc TEXT NOT NULL
                );
                CREATE TABLE script_blocks (
                    position INTEGER PRIMARY KEY,
                    id TEXT NOT NULL,
                    kind TEXT NOT NULL,
                    text TEXT NOT NULL,
                    scene_number TEXT,
                    synopsis TEXT,
                    color_tag TEXT,
                    dual_json TEXT
                );
                CREATE TABLE beat_cards (
                    position INTEGER PRIMARY KEY,
                    id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    body TEXT NOT NULL,
                    act_lane INTEGER NOT NULL,
                    x REAL NOT NULL,
                    y REAL NOT NULL,
                    color TEXT NOT NULL,
                    linked_scene_id TEXT
                );
                CREATE TABLE smart_type_entries (
                    position INTEGER PRIMARY KEY,
                    category TEXT NOT NULL,
                    value TEXT NOT NULL
                );
                CREATE TABLE snapshots (
                    id TEXT PRIMARY KEY,
                    label TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL,
                    payload_json TEXT NOT NULL
                );
                INSERT INTO project_meta (
                    id, schema_version, doc_id, mode, layout_style, font_preset, paper_size,
                    watermark_text, title, subtitle, author, adaptor_or_translator, contact,
                    draft_date, copyright_note, updated_at_utc
                ) VALUES (
                    1, 1, 'v1-doc', 'stage_play', 'iranian_classic_inline', 'parastoo', 'a4',
                    NULL, 'نمایشنامه قدیمی', NULL, 'سارا', NULL, NULL,
                    NULL, NULL, '2026-01-01T00:00:00Z'
                );
                INSERT INTO script_blocks (position, id, kind, text, scene_number, synopsis, color_tag, dual_json)
                VALUES (0, 'b1', 'dialogue', 'سلام', NULL, NULL, NULL, NULL);",
            )
            .expect("seed v1");
        }

        let store = ProjectStore::open_existing(&path).expect("open & migrate v1");
        let loaded = store.load_document().expect("load migrated doc");
        assert_eq!(loaded.id, "v1-doc");
        assert_eq!(loaded.script_direction, ScriptDirection::Rtl);
        assert_eq!(loaded.template_id, "iranian_classic_inline");
        assert!(loaded.custom_template.is_none());
        assert_eq!(loaded.blocks.len(), 1);
        assert_eq!(loaded.blocks[0].dir, None);
        assert_eq!(loaded.blocks[0].spans, None);

        // Re-opening again must remain idempotent.
        let store2 = ProjectStore::open_existing(&path).expect("reopen v2");
        assert_eq!(store2.load_document().expect("reload"), loaded);

        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn sql_injection_and_persian_special_chars_survive_untouched() {
        let mut doc = sample_doc();
        let payload = "'); DROP TABLE script_blocks; -- «می‌روم»";
        doc.title_page.title = payload.into();
        doc.blocks[1].text = payload.into();
        doc.custom_smart_type.push(("transition".into(), payload.into()));

        let mut store = ProjectStore::open_in_memory().expect("open");
        store.save_document(&doc).expect("save");
        let loaded = store.load_document().expect("load");
        assert_eq!(loaded.title_page.title, payload);
        assert_eq!(loaded.blocks[1].text, payload);
        assert_eq!(loaded.custom_smart_type.last().unwrap().1, payload);
    }

    #[test]
    fn snapshot_fifo_cap_prunes_oldest_beyond_fifty() {
        let mut store = ProjectStore::open_in_memory().expect("open");
        let mut doc = sample_doc();
        store.save_document(&doc).expect("save");

        for i in 1..=55 {
            doc.title_page.title = format!("نسخه {i}");
            store
                .create_snapshot(&format!("snap-{i}"), &doc)
                .expect("create snapshot");
        }

        let list = store.list_snapshots().expect("list snapshots");
        assert_eq!(list.len(), MAX_SNAPSHOTS);
        assert_eq!(list.first().unwrap().label, "snap-55");
        assert_eq!(list.last().unwrap().label, "snap-6");
    }

    #[test]
    fn restore_snapshot_creates_pre_restore_safety_snapshot() {
        let mut store = ProjectStore::open_in_memory().expect("open");
        let original = sample_doc();
        store.save_document(&original).expect("save original");
        let snap = store
            .create_snapshot("Before rewrite", &original)
            .expect("create snap");

        let mut modified = original.clone();
        modified.title_page.title = "بازنویسی جدید".into();
        store.save_document(&modified).expect("save modified");

        let restored = store.restore_snapshot(&snap.id).expect("restore");
        assert_eq!(restored, original);
        assert_eq!(store.load_document().expect("reload"), original);

        let list = store.list_snapshots().expect("list");
        assert_eq!(list.len(), 2);
        assert!(
            list[0].label.contains("Pre-restore safety"),
            "expected newest snapshot to be pre-restore safety, got {}",
            list[0].label
        );
        // Safety snapshot preserves the modified document.
        let safety_restored = store.restore_snapshot(&list[0].id).expect("restore safety");
        assert_eq!(safety_restored.title_page.title, "بازنویسی جدید");

        let err = store.restore_snapshot("nonexistent-id").unwrap_err();
        assert!(matches!(err, StorageError::NotFound(_)));
    }

    #[test]
    fn open_existing_rejects_missing_and_invalid_files_without_creating() {
        let missing = std::env::temp_dir().join(format!("farsi_missing_{}.fdrst", Uuid::new_v4()));
        assert!(!missing.exists());
        let err = ProjectStore::open_existing(&missing);
        assert!(matches!(err, Err(StorageError::NotFound(_))));
        assert!(!missing.exists(), "open_existing must not create missing file");

        let invalid = std::env::temp_dir().join(format!("farsi_invalid_{}.fdrst", Uuid::new_v4()));
        {
            let conn = Connection::open(&invalid).expect("create empty sqlite");
            conn.execute("CREATE TABLE unrelated (id INTEGER PRIMARY KEY)", [])
                .expect("create unrelated table");
        }
        let err_invalid = ProjectStore::open_existing(&invalid);
        assert!(matches!(err_invalid, Err(StorageError::NotFound(_))));
        let _ = std::fs::remove_file(&invalid);

        let valid = std::env::temp_dir().join(format!("farsi_valid_{}.fdrst", Uuid::new_v4()));
        let doc = sample_doc();
        {
            let mut store = ProjectStore::open(&valid).expect("create valid");
            store.save_document(&doc).expect("save valid");
        }
        let opened = ProjectStore::open_existing(&valid).expect("open existing valid");
        assert_eq!(opened.load_document().expect("load"), doc);
        let _ = std::fs::remove_file(&valid);
    }

    #[test]
    fn restore_snapshot_rolls_back_atomically_on_corrupted_payload() {
        let mut store = ProjectStore::open_in_memory().expect("open");
        let original = sample_doc();
        store.save_document(&original).expect("save original");
        store
            .conn
            .execute(
                "INSERT INTO snapshots (id, label, created_at_utc, payload_json)
                 VALUES ('bad-snap', 'corrupt', '2026-12-23T00:00:00Z', '{not-valid-json')",
                [],
            )
            .expect("insert corrupt snapshot");

        let err = store.restore_snapshot("bad-snap").unwrap_err();
        assert!(matches!(err, StorageError::Json(_)));
        assert_eq!(store.load_document().expect("active doc untouched"), original);
        assert_eq!(store.list_snapshots().expect("no spurious safety snap").len(), 1);
    }

    #[test]
    fn v3_round_trip_preserves_ghost_beats_alternates_tags_notes_and_revisions() {
        use crate::model::{
            ContinuationConfig, ProductionTag, RevisionSet, ScriptNote, TagCategory,
        };
        let mut doc = sample_doc();
        doc.blocks[1].omitted = true;
        doc.blocks[1].revision_id = Some("rev-blue".into());
        doc.blocks[1].alternates = Some(vec![
            "داخلی. کافه نادری - شب".into(),
            "داخلی. کافه نادری - بارانی".into(),
        ]);
        doc.blocks[1].active_alternate_index = Some(1);
        doc.blocks[1].cheat_level = Some(-1);
        doc.blocks[1].bookmark_label = Some("آغاز فصل".into());
        doc.blocks.push(ScriptBlock {
            id: "gb-1".into(),
            kind: ElementKind::GhostBeat,
            text: "ضرباهنگ درونی: سکوت سنگین قبل از خروج".into(),
            ..Default::default()
        });
        doc.notes.push(ScriptNote {
            id: "n-1".into(),
            block_id: "b2".into(),
            body: "لنز ۵۰ میلی‌متری".into(),
            color: "crimson".into(),
            resolved: false,
            created_at_utc: "2026-12-24T00:00:00Z".into(),
        });
        doc.revisions.push(RevisionSet {
            id: "rev-blue".into(),
            name: "بازنویسی آبی".into(),
            color: "blue".into(),
            date_label: "زمستان ۱۴۰۵".into(),
        });
        doc.active_revision_id = Some("rev-blue".into());
        doc.scenes_locked = true;
        doc.tags.push(ProductionTag {
            id: "tg-1".into(),
            block_id: "b2".into(),
            category_id: "props".into(),
            label: "کلید برنجی".into(),
            start_char: 0,
            end_char: 10,
        });
        doc.tag_categories = Some(vec![TagCategory {
            id: "props".into(),
            name_fa: "آکسسوار".into(),
            name_en: "Props".into(),
            color: "amber".into(),
            scope: "both".into(),
        }]);
        doc.continuation_config = Some(ContinuationConfig {
            more_label_fa: "(ادامه در صفحه بعد)".into(),
            ..Default::default()
        });

        let mut store = ProjectStore::open_in_memory().expect("open");
        store.save_document(&doc).expect("save v3");
        let loaded = store.load_document().expect("load v3");
        assert_eq!(loaded, doc);
    }

    #[test]
    fn recovery_store_rolling_ring_evicts_beyond_three_and_falls_back_on_corrupt_latest() {
        let dir = std::env::temp_dir().join(format!("farsi_draft_rec_{}", Uuid::new_v4()));
        let rec = RecoveryStore::new(&dir);

        let mut infos = Vec::new();
        for i in 1..=4 {
            let mut doc = crate::model::blank_document(
                ScriptMode::Screenplay,
                LayoutStyle::FinalDraftRtlBlock,
            );
            doc.id = format!("doc-{i}");
            doc.title_page.title = format!("نسخه {i}");
            infos.push(rec.write_checkpoint(&doc, None).expect("write checkpoint"));
        }

        // Oldest slot (#1) must be evicted and removed from disk.
        assert!(!dir.join(&infos[0].file_name).exists());
        assert!(dir.join(&infos[3].file_name).exists());

        let manifest = rec.read_manifest();
        assert_eq!(manifest.slots.len(), MAX_RECOVERY_SLOTS);
        assert_eq!(manifest.slots[0].title, "نسخه 4");

        // Corrupt newest slot (#4); load_checkpoint(None) must fall back cleanly to #3.
        fs::write(dir.join(&infos[3].file_name), b"not-a-valid-sqlite-db").unwrap();
        let (loaded_info, loaded_doc) = rec
            .load_checkpoint(None)
            .expect("should fall back to slot #3");
        assert_eq!(loaded_info.slot_id, infos[2].slot_id);
        assert_eq!(loaded_doc.title_page.title, "نسخه 3");

        rec.clear_all().expect("clear recovery");
        assert!(rec.latest_checkpoint().expect("latest after clear").is_none());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn incremental_upserts_skip_unchanged_rows_and_prune_shrinking_tables() {
        let mut doc = crate::model::blank_document(
            ScriptMode::Screenplay,
            LayoutStyle::FinalDraftRtlBlock,
        );
        doc.blocks = (0..500)
            .map(|i| ScriptBlock {
                id: format!("b{i}"),
                kind: if i % 5 == 0 {
                    ElementKind::SceneHeading
                } else {
                    ElementKind::Action
                },
                text: format!("متن بلوک شماره {i}"),
                ..Default::default()
            })
            .collect();
        doc.beats = (0..10)
            .map(|i| BeatCard {
                id: format!("bt{i}"),
                title: format!("ضرب {i}"),
                body: "شرح".into(),
                act_lane: (i % 3) as u8,
                x: i as f32 * 10.0,
                y: 20.0,
                color: "brass".into(),
                linked_scene_id: None,
            })
            .collect();
        doc.custom_smart_type = (0..12)
            .map(|i| ("character".into(), format!("شخصیت {i}")))
            .collect();

        let mut store = ProjectStore::open_in_memory().expect("open");
        store.save_document(&doc).expect("initial save");

        let before_noop: i64 = store
            .conn
            .query_row("SELECT total_changes()", [], |r| r.get(0))
            .unwrap();
        store.save_document(&doc).expect("unchanged save");
        let after_noop: i64 = store
            .conn
            .query_row("SELECT total_changes()", [], |r| r.get(0))
            .unwrap();
        // Only project_meta.updated_at_utc should touch a row.
        assert_eq!(after_noop - before_noop, 1);

        doc.blocks[250].text = "متن ویرایش‌شده".into();
        let before_one: i64 = store
            .conn
            .query_row("SELECT total_changes()", [], |r| r.get(0))
            .unwrap();
        store.save_document(&doc).expect("one-block edit save");
        let after_one: i64 = store
            .conn
            .query_row("SELECT total_changes()", [], |r| r.get(0))
            .unwrap();
        assert_eq!(after_one - before_one, 2);

        doc.blocks.truncate(20);
        doc.beats.truncate(3);
        doc.custom_smart_type.truncate(4);
        store.save_document(&doc).expect("shrink save");
        let loaded = store.load_document().expect("load shrunk");
        assert_eq!(loaded, doc);
    }
}
