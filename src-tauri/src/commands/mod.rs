use crate::engines::dispatch_translations;
use crate::shortcut::apply_shortcuts;
use crate::storage::{self, AppConfig, ShortcutConfig};
use crate::{apply_window_vibrancy, PopupPinState};
use std::sync::atomic::Ordering;
use tauri::{AppHandle, Emitter, Manager, State};

#[tauri::command]
pub fn get_config(app: AppHandle) -> AppConfig {
    storage::load_config(&app)
}

#[tauri::command]
pub fn save_config(app: AppHandle, config: AppConfig) -> Result<(), String> {
    storage::save_config(&app, &config)?;
    apply_window_vibrancy(&app, config.translucent_panel);
    let _ = app.emit("config-updated", &config);
    Ok(())
}

#[tauri::command]
pub fn set_translucent_panel(app: AppHandle, enabled: bool) -> Result<(), String> {
    let mut cfg = storage::load_config(&app);
    cfg.translucent_panel = enabled;
    storage::save_config(&app, &cfg)?;
    apply_window_vibrancy(&app, enabled);
    let _ = app.emit("config-updated", &cfg);
    Ok(())
}

#[tauri::command]
pub fn update_shortcuts(app: AppHandle, shortcuts: ShortcutConfig) -> Result<(), String> {
    apply_shortcuts(&app, &shortcuts)
}

#[tauri::command]
pub fn set_engine_api_key(engine_id: String, api_key: String) -> Result<String, String> {
    storage::save_api_key(&engine_id, &api_key)
}

#[tauri::command]
pub fn delete_engine_api_key(engine_id: String) -> Result<(), String> {
    storage::delete_api_key(&engine_id)
}

#[tauri::command]
pub fn translate_text(
    app: AppHandle,
    request_id: String,
    text: String,
    source_lang: String,
    target_lang: String,
) {
    let trimmed = text.trim().to_string();
    if trimmed.is_empty() {
        return;
    }
    dispatch_translations(app, request_id, trimmed, source_lang, target_lang);
}

#[tauri::command]
pub fn show_window(app: AppHandle, label: String) {
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.show();
        let _ = win.set_focus();
    }
}

#[tauri::command]
pub fn hide_window(app: AppHandle, label: String) {
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.hide();
    }
}

#[tauri::command]
pub fn set_popup_pinned(state: State<'_, PopupPinState>, pinned: bool) {
    state.0.store(pinned, Ordering::Relaxed);
}

#[tauri::command]
pub fn open_screenshot_overlay(app: AppHandle) {
    if let Some(win) = app.get_webview_window("screenshot") {
        let _ = win.show();
        let _ = win.set_focus();
    }
}
