mod commands;
mod dictionary;
mod engines;
mod history;
mod ocr;
mod screenshot;
mod selection;
mod shortcut;
mod storage;
mod updater;

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, PhysicalPosition, WindowEvent,
};

pub struct PopupPinState(pub AtomicBool);
pub struct PopupCenteredOnce(pub AtomicBool);
pub struct CloseBehaviorExit(pub AtomicBool);

pub fn apply_ui_language(app: &AppHandle, ui_language: &str) {
    let is_en = ui_language == "en";
    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.set_title(if is_en {
            "Clarity Settings"
        } else {
            "Clarity 设置"
        });
    }
    if let Some(tray) = app.tray_by_id("main-tray") {
        let _ = tray.set_tooltip(Some(if is_en {
            "Clarity Translator"
        } else {
            "Clarity 翻译"
        }));
    }
}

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
        use window_vibrancy::{apply_mica, clear_mica};
        if let Some(main_win) = app.get_webview_window("main") {
            if enabled {
                let _ = apply_mica(&main_win, None);
            } else {
                let _ = clear_mica(&main_win);
            }
        }
        if let Some(popup_win) = app.get_webview_window("popup") {
            if enabled {
                let _ = apply_mica(&popup_win, None);
            } else {
                let _ = clear_mica(&popup_win);
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        use window_vibrancy::{apply_vibrancy, clear_vibrancy, NSVisualEffectMaterial};
        if let Some(main_win) = app.get_webview_window("main") {
            if enabled {
                let _ = apply_vibrancy(&main_win, NSVisualEffectMaterial::HudWindow, None, None);
            } else {
                let _ = clear_vibrancy(&main_win);
            }
        }
        if let Some(popup_win) = app.get_webview_window("popup") {
            if enabled {
                let _ = apply_vibrancy(
                    &popup_win,
                    NSVisualEffectMaterial::HudWindow,
                    None,
                    Some(16.0),
                );
            } else {
                let _ = clear_vibrancy(&popup_win);
            }
        }
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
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

            // 注册系统托盘（右键弹出自定义圆角菜单窗口 tray_menu）
            let mut tray_builder = TrayIconBuilder::with_id("main-tray").tooltip("Clarity 翻译");
            if let Some(icon) = load_logo_image(&cfg.logo_style) {
                tray_builder = tray_builder.icon(icon);
            } else if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            tray_builder
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button,
                        button_state: MouseButtonState::Up,
                        position,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        match button {
                            MouseButton::Left => {
                                show_popup_window(app);
                            }
                            MouseButton::Right => {
                                if let Some(menu_win) = app.get_webview_window("tray_menu") {
                                    let scale = menu_win.scale_factor().unwrap_or(1.0);
                                    let win_w = (228.0 * scale) as i32;
                                    let win_h = (198.0 * scale) as i32;
                                    let mut x = position.x as i32 - win_w / 2;
                                    let mut y = position.y as i32 - win_h - (8.0 * scale) as i32;

                                    if let Ok(Some(monitor)) = menu_win.current_monitor() {
                                        let m_pos = monitor.position();
                                        let m_size = monitor.size();
                                        let min_x = m_pos.x + 8;
                                        let max_x = m_pos.x + m_size.width as i32 - win_w - 8;
                                        let min_y = m_pos.y + 8;
                                        if x < min_x {
                                            x = min_x;
                                        }
                                        if x > max_x {
                                            x = max_x;
                                        }
                                        if y < min_y {
                                            y = position.y as i32 + (8.0 * scale) as i32;
                                        }
                                    }

                                    let _ = menu_win.set_position(PhysicalPosition::new(x, y));
                                    let _ = menu_win.show();
                                    let _ = menu_win.set_focus();
                                }
                            }
                            _ => {}
                        }
                    }
                })
                .build(app)?;

            // tray_menu 失焦自动隐藏
            if let Some(menu_win) = handle.get_webview_window("tray_menu") {
                let win_clone = menu_win.clone();
                menu_win.on_window_event(move |event| {
                    if let WindowEvent::Focused(false) = event {
                        let _ = win_clone.hide();
                    }
                });
            }

            // 同步启动时的窗口图标与界面语言标题
            apply_logo_icon(&handle, &cfg.logo_style);
            apply_ui_language(&handle, &cfg.ui_language);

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
            commands::check_for_updates,
            commands::open_external_url,
            commands::quit_app,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Clarity");
}
