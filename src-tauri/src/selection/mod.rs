use arboard::Clipboard;
use std::time::{Duration, Instant};

#[cfg(target_os = "windows")]
fn send_ctrl_c() {
    use std::mem::size_of;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VK_C,
        VK_CONTROL, VK_MENU, VK_SHIFT,
    };

    let make_key = |vk: u16, flags: u32| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk,
                wScan: 0,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: 0,
            },
        },
    };

    // 先释放可能按住的修饰键（例如 Alt+D 触发时 Alt 仍在按住状态）
    let inputs = [
        make_key(VK_MENU as u16, KEYEVENTF_KEYUP),
        make_key(VK_SHIFT as u16, KEYEVENTF_KEYUP),
        make_key(VK_CONTROL as u16, 0),
        make_key(VK_C as u16, 0),
        make_key(VK_C as u16, KEYEVENTF_KEYUP),
        make_key(VK_CONTROL as u16, KEYEVENTF_KEYUP),
    ];

    unsafe {
        let _ = SendInput(inputs.len() as u32, inputs.as_ptr(), size_of::<INPUT>() as i32);
    }
}

#[cfg(target_os = "macos")]
fn send_copy_shortcut() {
    use std::process::Command;
    // Triggers macOS Accessibility permission prompt on first use if not granted yet
    let _ = Command::new("osascript")
        .args([
            "-e",
            "tell application \"System Events\" to keystroke \"c\" using command down",
        ])
        .status();
}

/// 备份剪贴板 -> 模拟复制按键取词 -> 读取变化 -> 恢复原剪贴板
pub fn capture_selected_text() -> Option<String> {
    let mut clipboard = Clipboard::new().ok()?;
    let backup = clipboard.get_text().ok();

    // 写入哨兵字符串以便准确检测复制操作是否真正复制到了新选区
    let sentinel = "__CLARITY_SELECTION_SENTINEL__";
    let _ = clipboard.set_text(sentinel.to_string());

    std::thread::sleep(Duration::from_millis(60));

    #[cfg(target_os = "windows")]
    send_ctrl_c();
    #[cfg(target_os = "macos")]
    send_copy_shortcut();

    let start = Instant::now();
    let mut captured: Option<String> = None;

    while start.elapsed() < Duration::from_millis(320) {
        std::thread::sleep(Duration::from_millis(25));
        if let Ok(text) = clipboard.get_text() {
            if text != sentinel {
                let trimmed = text.trim().to_string();
                if !trimmed.is_empty() {
                    captured = Some(trimmed);
                }
                break;
            }
        }
    }

    // 恢复用户原有剪贴板
    if let Some(prev) = backup {
        let _ = clipboard.set_text(prev);
    } else {
        let _ = clipboard.clear();
    }

    captured
}
