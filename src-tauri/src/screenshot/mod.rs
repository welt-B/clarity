use base64::{engine::general_purpose::STANDARD, Engine};
use image::{ImageBuffer, ImageFormat, Rgba};
use std::io::Cursor;
use std::sync::Mutex;

#[derive(Default)]
pub struct ScreenshotState {
    pub last_crop_png_base64: Mutex<Option<String>>,
}

/// 截取屏幕指定物理像素区域并编码为 PNG bytes
#[cfg(target_os = "windows")]
pub fn capture_region_png(x: i32, y: i32, width: i32, height: i32) -> Result<Vec<u8>, String> {
    use windows_sys::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC,
        GetDIBits, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
        SRCCOPY,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::GetDesktopWindow;

    if width <= 4 || height <= 4 {
        return Err("选区过小，请重新框选".into());
    }

    unsafe {
        let hwnd = GetDesktopWindow();
        let screen_dc = GetDC(hwnd);
        if screen_dc.is_null() {
            return Err("无法获取屏幕 DC".into());
        }

        let mem_dc = CreateCompatibleDC(screen_dc);
        if mem_dc.is_null() {
            ReleaseDC(hwnd, screen_dc);
            return Err("无法创建内存 DC".into());
        }

        let hbitmap = CreateCompatibleBitmap(screen_dc, width, height);
        if hbitmap.is_null() {
            DeleteDC(mem_dc);
            ReleaseDC(hwnd, screen_dc);
            return Err("无法创建兼容位图".into());
        }

        let old_obj = SelectObject(mem_dc, hbitmap);
        let blt_ok = BitBlt(mem_dc, 0, 0, width, height, screen_dc, x, y, SRCCOPY);
        if blt_ok == 0 {
            SelectObject(mem_dc, old_obj);
            DeleteObject(hbitmap);
            DeleteDC(mem_dc);
            ReleaseDC(hwnd, screen_dc);
            return Err("屏幕区域截图失败".into());
        }

        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width,
                biHeight: -height, // top-down
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB,
                biSizeImage: 0,
                biXPelsPerMeter: 0,
                biYPelsPerMeter: 0,
                biClrUsed: 0,
                biClrImportant: 0,
            },
            bmiColors: [std::mem::zeroed(); 1],
        };

        let mut bgra = vec![0u8; (width * height * 4) as usize];
        let lines = GetDIBits(
            mem_dc,
            hbitmap,
            0,
            height as u32,
            bgra.as_mut_ptr() as *mut _,
            &mut bmi,
            DIB_RGB_COLORS,
        );

        SelectObject(mem_dc, old_obj);
        DeleteObject(hbitmap);
        DeleteDC(mem_dc);
        ReleaseDC(hwnd, screen_dc);

        if lines == 0 {
            return Err("读取位图像素失败".into());
        }

        // BGRA -> RGBA
        for px in bgra.chunks_exact_mut(4) {
            px.swap(0, 2);
            px[3] = 255;
        }

        let img: ImageBuffer<Rgba<u8>, Vec<u8>> =
            ImageBuffer::from_raw(width as u32, height as u32, bgra)
                .ok_or_else(|| "构造图像缓冲区失败".to_string())?;

        let mut png_bytes = Vec::new();
        img.write_to(&mut Cursor::new(&mut png_bytes), ImageFormat::Png)
            .map_err(|e| format!("编码 PNG 失败: {e}"))?;

        Ok(png_bytes)
    }
}

#[cfg(target_os = "macos")]
pub fn capture_region_png(x: i32, y: i32, width: i32, height: i32) -> Result<Vec<u8>, String> {
    use std::fs;
    use std::process::Command;
    use std::time::{SystemTime, UNIX_EPOCH};

    if width <= 4 || height <= 4 {
        return Err("选区过小，请重新框选".into());
    }

    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp_path = std::env::temp_dir().join(format!("clarity_ocr_{nanos}.png"));
    let region = format!("{x},{y},{width},{height}");

    let status = Command::new("/usr/sbin/screencapture")
        .args(["-x", "-R", &region])
        .arg(&tmp_path)
        .status()
        .map_err(|e| format!("调用 macOS 截图失败: {e}"))?;

    if !status.success() {
        let _ = fs::remove_file(&tmp_path);
        return Err("截图失败，请在「系统设置 → 隐私与安全性 → 屏幕录制」中允许 Clarity".into());
    }

    let bytes = fs::read(&tmp_path).map_err(|e| format!("读取截图文件失败: {e}"));
    let _ = fs::remove_file(&tmp_path);
    bytes
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
pub fn capture_region_png(_x: i32, _y: i32, _width: i32, _height: i32) -> Result<Vec<u8>, String> {
    Err("当前平台暂未实现屏幕截图".into())
}

pub fn encode_png_base64(png_bytes: &[u8]) -> String {
    STANDARD.encode(png_bytes)
}
