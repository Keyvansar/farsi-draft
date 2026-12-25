//! Thin Tauri v2 desktop shell for Farsi Draft (`فارسی‌درفت`).

mod commands;
mod templates;

use std::sync::Mutex;

use tauri::Manager;

use commands::ProjectSession;
use templates::TemplateStore;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let (store, settings_path, recovery_dir) = match app.path().app_data_dir() {
                Ok(dir) => {
                    let s_path = dir.join("settings.json");
                    let r_dir = dir.join("recovery");
                    (TemplateStore::open_in_dir(dir), Some(s_path), Some(r_dir))
                }
                Err(_) => (TemplateStore::in_memory(), None, None),
            };
            app.manage(Mutex::new(ProjectSession::with_app_stores(
                store,
                settings_path,
                recovery_dir,
            )));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_health,
            commands::get_project_state,
            commands::new_project,
            commands::open_project,
            commands::save_project,
            commands::list_snapshots,
            commands::create_snapshot,
            commands::restore_snapshot,
            commands::compare_snapshot,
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
            commands::list_system_fonts,
            commands::list_templates,
            commands::save_custom_template,
            commands::delete_custom_template,
            commands::update_custom_smart_type,
            commands::get_app_settings,
            commands::update_app_settings,
            commands::reset_app_settings,
            commands::check_recovery,
            commands::restore_recovery,
            commands::discard_recovery,
            commands::validate_template_fonts,
            commands::render_page_preview_svg,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Farsi Draft");
}
