use crate::storage;
use reqwest::Client;
use serde_json::{json, Value};
use std::time::Duration;

#[cfg(target_os = "windows")]
pub fn recognize_png_native(png_bytes: &[u8]) -> Result<String, String> {
    use windows::Graphics::Imaging::BitmapDecoder;
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::Streams::{DataWriter, InMemoryRandomAccessStream};

    let stream = InMemoryRandomAccessStream::new()
        .map_err(|e| format!("创建内存流失败: {e}"))?;

    let writer = DataWriter::CreateDataWriter(&stream)
        .map_err(|e| format!("创建 DataWriter 失败: {e}"))?;
    writer
        .WriteBytes(png_bytes)
        .map_err(|e| format!("写入图像数据失败: {e}"))?;
    writer
        .StoreAsync()
        .map_err(|e| format!("StoreAsync 失败: {e}"))?
        .join()
        .map_err(|e| format!("等待图像写入失败: {e}"))?;
    writer
        .FlushAsync()
        .map_err(|e| format!("FlushAsync 失败: {e}"))?
        .join()
        .map_err(|e| format!("等待图像刷新失败: {e}"))?;
    writer
        .DetachStream()
        .map_err(|e| format!("DetachStream 失败: {e}"))?;

    stream.Seek(0).map_err(|e| format!("Seek 失败: {e}"))?;

    let decoder = BitmapDecoder::CreateAsync(&stream)
        .map_err(|e| format!("创建 BitmapDecoder 失败: {e}"))?
        .join()
        .map_err(|e| format!("解码图像失败: {e}"))?;

    let bitmap = decoder
        .GetSoftwareBitmapAsync()
        .map_err(|e| format!("获取 SoftwareBitmap 失败: {e}"))?
        .join()
        .map_err(|e| format!("转换位图失败: {e}"))?;

    let engine = OcrEngine::TryCreateFromUserProfileLanguages()
        .map_err(|e| format!("无法初始化 Windows OCR 引擎（请确认系统已安装语言包）: {e}"))?;

    let result = engine
        .RecognizeAsync(&bitmap)
        .map_err(|e| format!("OCR 识别启动失败: {e}"))?
        .join()
        .map_err(|e| format!("OCR 识别失败: {e}"))?;

    let lines = result.Lines().map_err(|e| format!("读取 OCR 行失败: {e}"))?;
    let mut out = Vec::new();
    for i in 0..lines.Size().unwrap_or(0) {
        if let Ok(line) = lines.GetAt(i) {
            if let Ok(text) = line.Text() {
                let s = text.to_string().trim().to_string();
                if !s.is_empty() {
                    out.push(s);
                }
            }
        }
    }

    Ok(out.join("\n"))
}

#[cfg(target_os = "macos")]
pub fn recognize_png_native(png_bytes: &[u8]) -> Result<String, String> {
    use std::ffi::CStr;
    use std::os::raw::{c_char, c_int, c_uchar};

    extern "C" {
        fn clarity_macos_ocr(
            png_bytes: *const c_uchar,
            png_len: usize,
            out_text: *mut *mut c_char,
            out_err: *mut *mut c_char,
        ) -> c_int;
        fn clarity_free_string(ptr: *mut c_char);
    }

    let mut out_text: *mut c_char = std::ptr::null_mut();
    let mut out_err: *mut c_char = std::ptr::null_mut();

    let status = unsafe {
        clarity_macos_ocr(
            png_bytes.as_ptr(),
            png_bytes.len(),
            &mut out_text,
            &mut out_err,
        )
    };

    let result = if status == 0 {
        if out_text.is_null() {
            Ok(String::new())
        } else {
            let s = unsafe { CStr::from_ptr(out_text) }
                .to_string_lossy()
                .into_owned();
            Ok(s)
        }
    } else if !out_err.is_null() {
        let e = unsafe { CStr::from_ptr(out_err) }
            .to_string_lossy()
            .into_owned();
        Err(format!("macOS Vision OCR 失败: {e}"))
    } else {
        Err(format!("macOS Vision OCR 失败 (code {status})"))
    };

    unsafe {
        if !out_text.is_null() {
            clarity_free_string(out_text);
        }
        if !out_err.is_null() {
            clarity_free_string(out_err);
        }
    }

    result
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
pub fn recognize_png_native(_png_bytes: &[u8]) -> Result<String, String> {
    Err("当前平台暂不支持系统原生 OCR".into())
}

/// 使用已配置的 OpenAI 兼容视觉模型直接从截图中提取文字
pub async fn recognize_with_vision_llm(
    app: &tauri::AppHandle,
    png_base64: &str,
) -> Result<String, String> {
    let cfg = storage::load_config(app);
    let preferred_id = cfg
        .ocr
        .preferred_vision_engine_id
        .as_deref()
        .unwrap_or("gemini");

    let has_usable_key = |id: &str| -> bool {
        if id == "ollama" {
            return true;
        }
        matches!(storage::read_api_key(id), Ok(Some(_)))
    };

    // 优先使用用户选择的视觉模型；若其未配置 Key，则尝试任意已启用且已填 Key 的兼容模型
    let engine = cfg
        .engines
        .iter()
        .find(|e| e.id == preferred_id && e.kind == "openai_compatible" && has_usable_key(&e.id))
        .or_else(|| {
            cfg.engines
                .iter()
                .find(|e| e.enabled && e.kind == "openai_compatible" && has_usable_key(&e.id))
        })
        .or_else(|| {
            cfg.engines
                .iter()
                .find(|e| e.kind == "openai_compatible" && e.id != "ollama" && has_usable_key(&e.id))
        })
        .ok_or_else(|| "请先在「翻译与大模型」中为支持视觉识别的模型填写 API Key，或在「截图 OCR」中选择对应模型".to_string())?;

    let api_key = if engine.id == "ollama" {
        None
    } else {
        Some(
            storage::read_api_key(&engine.id)?
                .ok_or_else(|| format!("请先在设置中填写 {} 的 API Key", engine.name))?,
        )
    };

    let base_url = engine
        .base_url
        .as_deref()
        .unwrap_or("https://generativelanguage.googleapis.com/v1beta/openai")
        .trim_end_matches('/');
    let model = engine.model.as_deref().unwrap_or("gemini-2.5-flash");
    let endpoint = format!("{base_url}/chat/completions");

    let client = Client::builder()
        .timeout(Duration::from_secs(40))
        .build()
        .map_err(|e| format!("初始化网络客户端失败: {e}"))?;

    let mut req = client.post(endpoint).json(&json!({
        "model": model,
        "messages": [
            {
                "role": "user",
                "content": [
                    {
                        "type": "text",
                        "text": "请准确提取图片中的所有文字，保持原有换行和段落顺序。只输出识别出的文字，不要添加解释或引号。"
                    },
                    {
                        "type": "image_url",
                        "image_url": {
                            "url": format!("data:image/png;base64,{png_base64}")
                        }
                    }
                ]
            }
        ]
    }));

    if let Some(key) = api_key {
        req = req.bearer_auth(key);
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("视觉模型请求失败: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        let preview: String = body.chars().take(160).collect();
        return Err(format!("视觉模型返回 HTTP {status}: {preview}"));
    }

    let data: Value = resp
        .json()
        .await
        .map_err(|e| format!("解析视觉模型响应失败: {e}"))?;

    data.get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("message"))
        .and_then(|m| m.get("content"))
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "视觉模型未识别到有效文字".into())
}
