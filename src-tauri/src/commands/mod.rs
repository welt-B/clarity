use crate::dictionary::{self, DictEntry};
use crate::engines::dispatch_translations;
use crate::history::{self, HistoryEntry, HistoryResultItem};
use crate::ocr;
use crate::screenshot::{self, ScreenshotState};
use crate::shortcut::apply_shortcuts;
use crate::storage::{self, AppConfig, ShortcutConfig};
use crate::updater::{self, UpdateCheckResult};
use crate::{
    apply_logo_icon, apply_ui_language, apply_window_vibrancy, hide_popup_window,
    show_popup_window, CloseBehaviorExit, PopupPinState,
};
use serde::Serialize;
use std::sync::atomic::Ordering;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrPopupPayload {
    pub text: String,
    pub from_screenshot: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[tauri::command]
pub fn get_config(app: AppHandle) -> AppConfig {
    storage::load_config(&app)
}

#[tauri::command]
pub fn save_config(app: AppHandle, config: AppConfig) -> Result<(), String> {
    storage::save_config(&app, &config)?;
    apply_window_vibrancy(&app, config.translucent_panel);
    apply_logo_icon(&app, &config.logo_style);
    apply_ui_language(&app, &config.ui_language);
    app.state::<CloseBehaviorExit>()
        .0
        .store(config.close_behavior == "exit", Ordering::Relaxed);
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
    if label == "popup" {
        show_popup_window(&app);
        return;
    }
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.show();
        let _ = win.set_focus();
    }
}

#[tauri::command]
pub fn hide_window(app: AppHandle, label: String) {
    if label == "popup" {
        hide_popup_window(&app);
        return;
    }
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

#[tauri::command]
pub fn submit_screenshot_region(
    app: AppHandle,
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    dpr: Option<f64>,
) {
    // Windows GDI BitBlt 使用物理像素；macOS screencapture -R 使用逻辑点坐标
    let scale = if cfg!(target_os = "windows") {
        dpr.unwrap_or(1.0).max(0.5)
    } else {
        1.0
    };
    let cap_x = (x as f64 * scale).round() as i32;
    let cap_y = (y as f64 * scale).round() as i32;
    let cap_w = (width as f64 * scale).round() as i32;
    let cap_h = (height as f64 * scale).round() as i32;

    // 先隐藏遮罩窗口，避免遮罩层被截进画面
    if let Some(win) = app.get_webview_window("screenshot") {
        let _ = win.hide();
    }

    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(120));

        let payload = match screenshot::capture_region_png(cap_x, cap_y, cap_w, cap_h) {
            Ok(png_bytes) => {
                let b64 = screenshot::encode_png_base64(&png_bytes);
                if let Ok(mut guard) = app.state::<ScreenshotState>().last_crop_png_base64.lock() {
                    *guard = Some(b64);
                }

                match ocr::recognize_png_native(&png_bytes) {
                    Ok(text) if !text.trim().is_empty() => OcrPopupPayload {
                        text,
                        from_screenshot: true,
                        error: None,
                    },
                    Ok(_) => OcrPopupPayload {
                        text: String::new(),
                        from_screenshot: true,
                        error: Some("未识别到文字，可点击「视觉重识」使用大模型识别".into()),
                    },
                    Err(e) => OcrPopupPayload {
                        text: String::new(),
                        from_screenshot: true,
                        error: Some(e),
                    },
                }
            }
            Err(e) => OcrPopupPayload {
                text: String::new(),
                from_screenshot: false,
                error: Some(e),
            },
        };

        if let Some(popup) = app.get_webview_window("popup") {
            let _ = popup.show();
            let _ = popup.set_focus();
        }
        let _ = app.emit("popup-ocr-text", payload);
    });
}

#[tauri::command]
pub async fn retry_ocr_with_vision(app: AppHandle) -> Result<String, String> {
    let b64 = app
        .state::<ScreenshotState>()
        .last_crop_png_base64
        .lock()
        .map_err(|_| "读取缓存截图失败".to_string())?
        .clone()
        .ok_or_else(|| "没有可用的最近截图".to_string())?;

    ocr::recognize_with_vision_llm(&app, &b64).await
}

#[tauri::command]
pub async fn lookup_dictionary(word: String) -> Result<Option<DictEntry>, String> {
    dictionary::lookup_free_dictionary(&word).await
}

#[tauri::command]
pub fn save_history_entry(
    app: AppHandle,
    source_text: String,
    source_lang: String,
    target_lang: String,
    origin: String,
    results: Vec<HistoryResultItem>,
) -> Result<(), String> {
    history::insert_entry(&app, &source_text, &source_lang, &target_lang, &origin, &results)
}

#[tauri::command]
pub fn list_history(
    app: AppHandle,
    query: Option<String>,
    origin: Option<String>,
    limit: Option<i64>,
) -> Result<Vec<HistoryEntry>, String> {
    history::list_entries(&app, query.as_deref(), origin.as_deref(), limit)
}

#[tauri::command]
pub fn delete_history_entry(app: AppHandle, id: i64) -> Result<(), String> {
    history::delete_entry(&app, id)
}

#[tauri::command]
pub fn clear_history(app: AppHandle) -> Result<(), String> {
    history::clear_entries(&app)
}

#[tauri::command]
pub async fn check_for_updates() -> Result<UpdateCheckResult, String> {
    updater::check_github_release().await
}

#[tauri::command]
pub fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| format!("打开链接失败: {e}"))
}

#[tauri::command]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}
