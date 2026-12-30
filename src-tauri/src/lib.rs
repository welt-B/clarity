mod commands;
mod dictionary;
mod engines;
mod history;
mod ocr;
mod screenshot;
mod selection;
mod shortcut;
mod storage;

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WindowEvent,
};

pub struct PopupPinState(pub AtomicBool);
pub struct PopupCenteredOnce(pub AtomicBool);
pub struct CloseBehaviorExit(pub AtomicBool);

pub fn show_popup_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("popup") {
        let already_centered = app
            .state::<PopupCenteredOnce>()
            .0
            .swap(true, Ordering::Relaxed);
        if !already_centered {
            let _ = win.center();
        }
        let _ = win.show();
        let _ = win.set_focus();
    }
}

pub fn hide_popup_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("popup") {
        let _ = win.hide();
        let _ = app.emit("popup-cleared", ());
    }
}

fn load_logo_image(style: &str) -> Option<tauri::image::Image<'static>> {
    let bytes: &[u8] = match style {
        "classic" => include_bytes!("../icons/logos/classic.png"),
        "neon" => include_bytes!("../icons/logos/neon.png"),
        "anime" => include_bytes!("../icons/logos/anime.png"),
        _ => include_bytes!("../icons/logos/monogram.png"),
    };
    let rgba = image::load_from_memory(bytes).ok()?.to_rgba8();
    let (w, h) = rgba.dimensions();
    Some(tauri::image::Image::new_owned(rgba.into_raw(), w, h))
}

pub fn apply_logo_icon(app: &AppHandle, style: &str) {
    let Some(img) = load_logo_image(style) else {
        return;
    };
    if let Some(tray) = app.tray_by_id("main-tray") {
        let _ = tray.set_icon(Some(img.clone()));
    }
    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.set_icon(img.clone());
    }
    if let Some(popup_win) = app.get_webview_window("popup") {
        let _ = popup_win.set_icon(img);
    }
}

pub fn apply_window_vibrancy(app: &AppHandle, enabled: bool) {
    #[cfg(target_os = "windows")]
    {
        use window_vibrancy::{apply_acrylic, apply_mica, clear_acrylic, clear_mica};
        if let Some(main_win) = app.get_webview_window("main") {
            if enabled {
                let _ = apply_mica(&main_win, None);
            } else {
                let _ = clear_mica(&main_win);
            }
        }
        if let Some(popup_win) = app.get_webview_window("popup") {
            if enabled {
                let _ = apply_acrylic(&popup_win, None);
            } else {
                let _ = clear_acrylic(&popup_win);
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, enabled);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.unminimize();
                let _ = win.show();
                let _ = win.set_focus();
            }
        }))
        .manage(PopupPinState(AtomicBool::new(false)))
        .manage(PopupCenteredOnce(AtomicBool::new(false)))
        .manage(CloseBehaviorExit(AtomicBool::new(false)))
        .manage(screenshot::ScreenshotState::default())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let handle = app.handle().clone();

            // 加载配置并初始化本地历史数据库、按用户偏好决定是否启用毛玻璃与关闭行为
            history::init_db(&handle);
            let cfg = storage::load_config(&handle);
            handle
                .state::<CloseBehaviorExit>()
                .0
                .store(cfg.close_behavior == "exit", Ordering::Relaxed);
            apply_window_vibrancy(&handle, cfg.translucent_panel);

            // 注册系统托盘菜单
            let show_popup = MenuItem::with_id(app, "show_popup", "打开翻译弹窗", true, None::<&str>)?;
            let screenshot = MenuItem::with_id(app, "screenshot", "截图 OCR 翻译", true, None::<&str>)?;
            let settings = MenuItem::with_id(app, "settings", "打开主面板", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "退出 Clarity", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_popup, &screenshot, &settings, &quit])?;

            let mut tray_builder = TrayIconBuilder::with_id("main-tray")
                .menu(&menu)
                .tooltip("Clarity 翻译");
            if let Some(icon) = load_logo_image(&cfg.logo_style) {
                tray_builder = tray_builder.icon(icon);
            } else if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            tray_builder
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show_popup" => {
                        show_popup_window(app);
                    }
                    "screenshot" => {
                        if let Some(w) = app.get_webview_window("screenshot") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                    "settings" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        show_popup_window(app);
                    }
                })
                .build(app)?;

            // 同步启动时的窗口图标
            apply_logo_icon(&handle, &cfg.logo_style);

            // 注册用户自定义全局快捷键
            let _ = shortcut::apply_shortcuts(&handle, &cfg.shortcuts);

            // popup 未钉住时，失焦自动隐藏并通知前端清空输入与结果
            if let Some(popup_win) = handle.get_webview_window("popup") {
                let app_clone = handle.clone();
                popup_win.on_window_event(move |event| {
                    if let WindowEvent::Focused(false) = event {
                        let pinned = app_clone.state::<PopupPinState>().0.load(Ordering::Relaxed);
                        if !pinned {
                            hide_popup_window(&app_clone);
                        }
                    }
                });
            }

            // 关闭 main 设置窗时，根据用户设置决定最小化到托盘还是直接退出整个应用
            if let Some(main_win) = handle.get_webview_window("main") {
                let win_clone = main_win.clone();
                let app_clone = handle.clone();
                main_win.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        let should_exit = app_clone
                            .state::<CloseBehaviorExit>()
                            .0
                            .load(Ordering::Relaxed);
                        api.prevent_close();
                        if should_exit {
                            app_clone.exit(0);
                        } else {
                            let _ = win_clone.hide();
                        }
                    }
                });
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_config,
            commands::save_config,
            commands::set_translucent_panel,
            commands::update_shortcuts,
            commands::set_engine_api_key,
            commands::delete_engine_api_key,
            commands::translate_text,
            commands::show_window,
            commands::hide_window,
            commands::set_popup_pinned,
            commands::open_screenshot_overlay,
            commands::submit_screenshot_region,
            commands::retry_ocr_with_vision,
            commands::lookup_dictionary,
            commands::save_history_entry,
            commands::list_history,
            commands::delete_history_entry,
            commands::clear_history,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Clarity");
}
