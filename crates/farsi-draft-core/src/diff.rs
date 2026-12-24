//! Block-level LCS redline diff engine for snapshot comparison.

use serde::{Deserialize, Serialize};

use crate::model::{ElementKind, ScriptBlock};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DiffStatus {
    Unchanged,
    Added,
    Removed,
    Modified,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DiffEntry {
    pub status: DiffStatus,
    pub kind: ElementKind,
    pub old_text: Option<String>,
    pub new_text: Option<String>,
    pub block_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DiffReport {
    pub entries: Vec<DiffEntry>,
    pub added_count: usize,
    pub removed_count: usize,
    pub modified_count: usize,
    pub unchanged_count: usize,
}

pub fn diff_blocks(old_blocks: &[ScriptBlock], new_blocks: &[ScriptBlock]) -> DiffReport {
    let n = old_blocks.len();
    let m = new_blocks.len();
    let mut dp = vec![vec![0usize; m + 1]; n + 1];

    for i in (0..n).rev() {
        for j in (0..m).rev() {
            if old_blocks[i].kind == new_blocks[j].kind && old_blocks[i].text == new_blocks[j].text
            {
                dp[i][j] = dp[i + 1][j + 1] + 1;
            } else {
                dp[i][j] = dp[i + 1][j].max(dp[i][j + 1]);
            }
        }
    }

    let mut raw: Vec<DiffEntry> = Vec::new();
    let (mut i, mut j) = (0usize, 0usize);
    while i < n && j < m {
        if old_blocks[i].kind == new_blocks[j].kind && old_blocks[i].text == new_blocks[j].text {
            raw.push(DiffEntry {
                status: DiffStatus::Unchanged,
                kind: new_blocks[j].kind,
                old_text: Some(old_blocks[i].text.clone()),
                new_text: Some(new_blocks[j].text.clone()),
                block_id: Some(new_blocks[j].id.clone()),
            });
            i += 1;
            j += 1;
        } else if dp[i + 1][j] >= dp[i][j + 1] {
            raw.push(DiffEntry {
                status: DiffStatus::Removed,
                kind: old_blocks[i].kind,
                old_text: Some(old_blocks[i].text.clone()),
                new_text: None,
                block_id: Some(old_blocks[i].id.clone()),
            });
            i += 1;
        } else {
            raw.push(DiffEntry {
                status: DiffStatus::Added,
                kind: new_blocks[j].kind,
                old_text: None,
                new_text: Some(new_blocks[j].text.clone()),
                block_id: Some(new_blocks[j].id.clone()),
            });
            j += 1;
        }
    }
    while i < n {
        raw.push(DiffEntry {
            status: DiffStatus::Removed,
            kind: old_blocks[i].kind,
            old_text: Some(old_blocks[i].text.clone()),
            new_text: None,
            block_id: Some(old_blocks[i].id.clone()),
        });
        i += 1;
    }
    while j < m {
        raw.push(DiffEntry {
            status: DiffStatus::Added,
            kind: new_blocks[j].kind,
            old_text: None,
            new_text: Some(new_blocks[j].text.clone()),
            block_id: Some(new_blocks[j].id.clone()),
        });
        j += 1;
    }

    // Coalesce adjacent Removed + Added of the same ElementKind into Modified.
    let mut entries = Vec::with_capacity(raw.len());
    let mut k = 0;
    while k < raw.len() {
        if k + 1 < raw.len()
            && raw[k].status == DiffStatus::Removed
            && raw[k + 1].status == DiffStatus::Added
            && raw[k].kind == raw[k + 1].kind
        {
            entries.push(DiffEntry {
                status: DiffStatus::Modified,
                kind: raw[k + 1].kind,
                old_text: raw[k].old_text.clone(),
                new_text: raw[k + 1].new_text.clone(),
                block_id: raw[k + 1].block_id.clone(),
            });
            k += 2;
        } else {
            entries.push(raw[k].clone());
            k += 1;
        }
    }

    let mut added_count = 0;
    let mut removed_count = 0;
    let mut modified_count = 0;
    let mut unchanged_count = 0;
    for entry in &entries {
        match entry.status {
            DiffStatus::Added => added_count += 1,
            DiffStatus::Removed => removed_count += 1,
            DiffStatus::Modified => modified_count += 1,
            DiffStatus::Unchanged => unchanged_count += 1,
        }
    }

    DiffReport {
        entries,
        added_count,
        removed_count,
        modified_count,
        unchanged_count,
    }
}
