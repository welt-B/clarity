use crate::selection::capture_selected_text;
use crate::show_popup_window;
use crate::storage::ShortcutConfig;
use std::str::FromStr;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

pub fn apply_shortcuts(app: &AppHandle, shortcuts: &ShortcutConfig) -> Result<(), String> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();

    register_action(app, &shortcuts.selection_translate, Action::SelectionTranslate)?;
    register_action(app, &shortcuts.input_translate, Action::InputTranslate)?;
    register_action(app, &shortcuts.screenshot_ocr, Action::ScreenshotOcr)?;
    Ok(())
}

#[derive(Clone, Copy)]
enum Action {
    SelectionTranslate,
    InputTranslate,
    ScreenshotOcr,
}

fn register_action(app: &AppHandle, accel: &str, action: Action) -> Result<(), String> {
    let trimmed = accel.trim();
    if trimmed.is_empty() {
        return Ok(());
    }
    let parsed = Shortcut::from_str(trimmed)
        .map_err(|e| format!("无效快捷键 \"{trimmed}\": {e}"))?;
    let handle = app.clone();

    app.global_shortcut()
        .on_shortcut(parsed, move |_app, _shortcut, event| {
            if event.state != ShortcutState::Pressed {
                return;
            }
            match action {
                Action::SelectionTranslate => {
                    let app_bg = handle.clone();
                    std::thread::spawn(move || {
                        let captured = capture_selected_text();
                        show_popup_window(&app_bg);
                        if let Some(text) = captured {
                            let _ = app_bg.emit("popup-source-text", text);
                        }
                    });
                }
                Action::InputTranslate => {
                    show_popup_window(&handle);
                    let _ = handle.emit("popup-focus-input", ());
                }
                Action::ScreenshotOcr => {
                    if let Some(win) = handle.get_webview_window("screenshot") {
                        let _ = win.show();
                        let _ = win.set_focus();
                    }
                }
            }
        })
        .map_err(|e| format!("注册快捷键 \"{accel}\" 失败（可能已被其他程序占用）: {e}"))
}
