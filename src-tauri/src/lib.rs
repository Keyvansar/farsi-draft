//! Thin Tauri v2 desktop shell for Farsi Draft (`فارسی‌درفت`).

mod commands;

use std::sync::Mutex;

use commands::ProjectSession;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Mutex::new(ProjectSession::new()))
        .invoke_handler(tauri::generate_handler![
            commands::app_health,
            commands::get_project_state,
            commands::new_project,
            commands::open_project,
            commands::save_project,
            commands::list_snapshots,
            commands::create_snapshot,
            commands::restore_snapshot,
            commands::sync_blocks_and_paginate,
            commands::query_smart_type,
            commands::apply_auto_zwnj,
            commands::run_document_hygiene,
            commands::save_beat_board,
            commands::link_beat_to_scene,
            commands::reorder_scenes,
            commands::get_script_analytics,
            commands::export_document,
            commands::import_document,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Farsi Draft");
}
