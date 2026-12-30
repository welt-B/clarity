use crate::storage::{self, EngineConfig};
use futures_util::StreamExt;
use reqwest::Client;
use serde::Serialize;
use serde_json::{json, Value};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TranslationEvent {
    pub request_id: String,
    pub engine_id: String,
    pub engine_name: String,
    pub status: String, // "loading" | "streaming" | "done" | "error"
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub elapsed_ms: Option<u64>,
}

fn contains_cjk(text: &str) -> bool {
    text.chars().any(|c| {
        matches!(
            c as u32,
            0x4E00..=0x9FFF | 0x3400..=0x4DBF | 0x3040..=0x30FF | 0xAC00..=0xD7AF
        )
    })
}

fn resolve_langs(text: &str, source: &str, target: &str) -> (String, String) {
    let resolved_target = if target == "auto" {
        if contains_cjk(text) {
            "en".to_string()
        } else {
            "zh-CN".to_string()
        }
    } else {
        target.to_string()
    };

    (source.to_string(), resolved_target)
}

fn lang_label(code: &str) -> &str {
    match code {
        "zh-CN" | "zh" | "zh-Hans" => "简体中文",
        "en" => "English",
        "ja" => "日本語",
        "ko" => "한국어",
        "fr" => "Français",
        "de" => "Deutsch",
        "es" => "Español",
        _ => code,
    }
}

fn bing_lang_code(code: &str) -> &str {
    match code {
        "zh-CN" => "zh-Hans",
        "auto" => "auto-detect",
        other => other,
    }
}

fn http_client() -> Client {
    Client::builder()
        .timeout(Duration::from_secs(30))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
        .build()
        .unwrap_or_else(|_| Client::new())
}

pub fn dispatch_translations(
    app: AppHandle,
    request_id: String,
    text: String,
    source_lang: String,
    target_lang: String,
) {
    let cfg = storage::load_config(&app);
    let (src, tgt) = resolve_langs(&text, &source_lang, &target_lang);
    let client = http_client();

    let enabled_engines: Vec<EngineConfig> = cfg
        .engines
        .into_iter()
        .filter(|e| e.enabled && e.kind != "dictionary")
        .collect();

    for engine in enabled_engines {
        let app_clone = app.clone();
        let req_id = request_id.clone();
        let input = text.clone();
        let src_c = src.clone();
        let tgt_c = tgt.clone();
        let client_c = client.clone();

        tauri::async_runtime::spawn(async move {
            let start = Instant::now();
            let _ = app_clone.emit(
                "translation-event",
                TranslationEvent {
                    request_id: req_id.clone(),
                    engine_id: engine.id.clone(),
                    engine_name: engine.name.clone(),
                    status: "loading".into(),
                    text: String::new(),
                    error: None,
                    elapsed_ms: None,
                },
            );

            let res = match engine.kind.as_str() {
                "free_web" if engine.id == "google" => {
                    translate_google(&client_c, &input, &src_c, &tgt_c).await
                }
                "free_web" if engine.id == "bing" => {
                    translate_bing(&client_c, &input, &src_c, &tgt_c).await
                }
                "openai_compatible" => {
                    translate_openai_stream(
                        &app_clone,
                        &client_c,
                        &req_id,
                        &engine,
                        &input,
                        &tgt_c,
                        start,
                    )
                    .await
                }
                _ => Err("暂不支持该引擎类型".into()),
            };

            let elapsed = start.elapsed().as_millis() as u64;
            match res {
                Ok(final_text) => {
                    let _ = app_clone.emit(
                        "translation-event",
                        TranslationEvent {
                            request_id: req_id,
                            engine_id: engine.id,
                            engine_name: engine.name,
                            status: "done".into(),
                            text: final_text,
                            error: None,
                            elapsed_ms: Some(elapsed),
                        },
                    );
                }
                Err(err) => {
                    let _ = app_clone.emit(
                        "translation-event",
                        TranslationEvent {
                            request_id: req_id,
                            engine_id: engine.id,
                            engine_name: engine.name,
                            status: "error".into(),
                            text: String::new(),
                            error: Some(err),
                            elapsed_ms: Some(elapsed),
                        },
                    );
                }
            }
        });
    }
}

async fn translate_google(
    client: &Client,
    text: &str,
    source: &str,
    target: &str,
) -> Result<String, String> {
    let sl = if source == "auto" { "auto" } else { source };
    let resp = client
        .get("https://translate.googleapis.com/translate_a/single")
        .query(&[
            ("client", "gtx"),
            ("sl", sl),
            ("tl", target),
            ("dt", "t"),
            ("dt", "bd"),
            ("q", text),
        ])
        .send()
        .await
        .map_err(|e| format!("网络请求失败: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Google 返回 HTTP {}", resp.status()));
    }

    let data: Value = resp
        .json()
        .await
        .map_err(|e| format!("解析 Google 响应失败: {e}"))?;

    let mut out = String::new();
    if let Some(sentences) = data.get(0).and_then(|v| v.as_array()) {
        for s in sentences {
            if let Some(seg) = s.get(0).and_then(|v| v.as_str()) {
                out.push_str(seg);
            }
        }
    }

    // 查单词/短语时附加 dt=bd 返回的多词性释义（例如 noun / verb / adj）
    let mut dict_lines = Vec::new();
    if let Some(dict_groups) = data.get(1).and_then(|v| v.as_array()) {
        for group in dict_groups.iter().take(5) {
            let pos = group.get(0).and_then(|v| v.as_str()).unwrap_or("");
            let terms: Vec<&str> = group
                .get(1)
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|t| t.as_str())
                        .take(5)
                        .collect()
                })
                .unwrap_or_default();
            if !pos.is_empty() && !terms.is_empty() {
                dict_lines.push(format!("[{pos}] {}", terms.join("；")));
            }
        }
    }

    if !dict_lines.is_empty() {
        if !out.is_empty() {
            out.push_str("\n\n");
        }
        out.push_str(&dict_lines.join("\n"));
    }

    if out.is_empty() {
        Err("未获取到译文内容".into())
    } else {
        Ok(out)
    }
}

fn extract_between<'a>(src: &'a str, start: &str, end: &str) -> Option<&'a str> {
    let s = src.find(start)? + start.len();
    let rest = &src[s..];
    let e = rest.find(end)?;
    Some(&rest[..e])
}

async fn fetch_bing_session(
    client: &Client,
    entry_url: &str,
) -> Result<(String, String, String, String, String), String> {
    let page_resp = client
        .get(entry_url)
        .timeout(Duration::from_secs(10))
        .send()
        .await
        .map_err(|e| format!("连接 {entry_url} 失败: {e}"))?;

    if !page_resp.status().is_success() {
        return Err(format!("{entry_url} 返回 HTTP {}", page_resp.status()));
    }

    let final_origin = page_resp.url().origin().ascii_serialization();
    let cookie_header = page_resp
        .headers()
        .get_all(reqwest::header::SET_COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .filter_map(|raw| raw.split(';').next())
        .collect::<Vec<_>>()
        .join("; ");

    let html = page_resp
        .text()
        .await
        .map_err(|e| format!("读取 Bing 页面失败: {e}"))?;

    let ig = extract_between(&html, "IG:\"", "\"")
        .ok_or_else(|| "未能解析 Bing IG 参数".to_string())?
        .to_string();
    let helper = extract_between(&html, "var params_AbusePreventionHelper = [", "];")
        .ok_or_else(|| "未能解析 Bing 令牌参数".to_string())?;

    let mut parts = helper.splitn(3, ',');
    let key = parts
        .next()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Bing key 解析失败".to_string())?
        .to_string();
    let token = parts
        .next()
        .map(|s| s.trim().trim_matches('"'))
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Bing token 解析失败".to_string())?
        .to_string();

    Ok((final_origin, cookie_header, ig, key, token))
}

fn no_proxy_client() -> Client {
    Client::builder()
        .no_proxy()
        .timeout(Duration::from_secs(12))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
        .build()
        .unwrap_or_else(|_| Client::new())
}

async fn translate_bing(
    client: &Client,
    text: &str,
    source: &str,
    target: &str,
) -> Result<String, String> {
    // 先尝试国内直连客户端（避免系统代理关闭后残留死端口导致请求失败），再尝试默认客户端与国际版
    let direct = no_proxy_client();
    let attempts: [(&Client, &str); 3] = [
        (&direct, "https://cn.bing.com/translator"),
        (client, "https://cn.bing.com/translator"),
        (client, "https://www.bing.com/translator"),
    ];

    let mut errors = Vec::new();
    let mut session = None;
    let mut active_client = &direct;

    for (c, entry) in attempts {
        match fetch_bing_session(c, entry).await {
            Ok(s) => {
                session = Some(s);
                active_client = c;
                break;
            }
            Err(e) => {
                errors.push(e);
            }
        }
    }

    let (final_origin, cookie_header, ig, key, token) =
        session.ok_or_else(|| errors.join(" | "))?;

    let from = bing_lang_code(source);
    let to = bing_lang_code(target);

    let url = format!("{final_origin}/ttranslatev3?isVertical=1&IG={ig}&IID=translator.5023.1");
    let mut req = active_client
        .post(url)
        .header("Referer", format!("{final_origin}/translator"))
        .header("Origin", &final_origin)
        .form(&[
            ("fromLang", from),
            ("to", to),
            ("text", text),
            ("token", &token),
            ("key", &key),
            ("tryFetchingGenderDebiasedTranslations", "true"),
        ]);

    if !cookie_header.is_empty() {
        req = req.header(reqwest::header::COOKIE, cookie_header);
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Bing 翻译请求失败: {e}"))?;

    let status = resp.status();
    let body = resp
        .text()
        .await
        .map_err(|e| format!("读取 Bing 响应失败: {e}"))?;

    if !status.is_success() {
        let preview: String = body.chars().take(120).collect();
        return Err(format!("Bing 返回 HTTP {status}: {preview}"));
    }

    let data: Value = serde_json::from_str(&body).map_err(|_| {
        let preview: String = body.chars().take(120).collect();
        if preview.is_empty() {
            "Bing 返回了空响应，请稍后重试".to_string()
        } else {
            format!("解析 Bing 响应失败: {preview}")
        }
    })?;

    if let Some(err_msg) = data.get("errorMessage").and_then(|v| v.as_str()) {
        return Err(format!("Bing 接口提示: {err_msg}"));
    }

    data.get(0)
        .and_then(|v| v.get("translations"))
        .and_then(|v| v.get(0))
        .and_then(|v| v.get("text"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .ok_or_else(|| "Bing 响应中未找到译文".into())
}

async fn translate_openai_stream(
    app: &AppHandle,
    client: &Client,
    request_id: &str,
    engine: &EngineConfig,
    text: &str,
    target_lang: &str,
    start: Instant,
) -> Result<String, String> {
    let base_url = engine
        .base_url
        .as_deref()
        .unwrap_or("https://api.openai.com/v1")
        .trim_end_matches('/');
    let model = engine.model.as_deref().unwrap_or("gpt-4o-mini");

    let api_key = if engine.id == "ollama" {
        None
    } else {
        let key = storage::read_api_key(&engine.id)?
            .ok_or_else(|| format!("请先在设置中填写 {} 的 API Key", engine.name))?;
        Some(key)
    };

    let endpoint = format!("{base_url}/chat/completions");
    let system_prompt = format!(
        "你是专业翻译助手。请将用户输入准确、自然地翻译为{}。只输出译文，不要添加解释、引号或多余前缀。",
        lang_label(target_lang)
    );

    let mut req = client.post(endpoint).json(&json!({
        "model": model,
        "stream": true,
        "messages": [
            { "role": "system", "content": system_prompt },
            { "role": "user", "content": text }
        ]
    }));

    if let Some(key) = api_key {
        req = req.bearer_auth(key);
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("模型请求失败: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        let preview: String = body.chars().take(160).collect();
        return Err(format!("模型返回 HTTP {status}: {preview}"));
    }

    let mut stream = resp.bytes_stream();
    let mut buffer = String::new();
    let mut accumulated = String::new();

    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| format!("读取流式响应失败: {e}"))?;
        buffer.push_str(&String::from_utf8_lossy(&chunk));

        while let Some(pos) = buffer.find('\n') {
            let line = buffer[..pos].trim().to_string();
            buffer = buffer[pos + 1..].to_string();

            if !line.starts_with("data:") {
                continue;
            }
            let payload = line.trim_start_matches("data:").trim();
            if payload == "[DONE]" {
                continue;
            }
            if let Ok(json_val) = serde_json::from_str::<Value>(payload) {
                if let Some(delta) = json_val
                    .get("choices")
                    .and_then(|c| c.get(0))
                    .and_then(|c| c.get("delta"))
                    .and_then(|d| d.get("content"))
                    .and_then(|v| v.as_str())
                {
                    accumulated.push_str(delta);
                    let _ = app.emit(
                        "translation-event",
                        TranslationEvent {
                            request_id: request_id.to_string(),
                            engine_id: engine.id.clone(),
                            engine_name: engine.name.clone(),
                            status: "streaming".into(),
                            text: accumulated.clone(),
                            error: None,
                            elapsed_ms: Some(start.elapsed().as_millis() as u64),
                        },
                    );
                }
            }
        }
    }

    if accumulated.is_empty() {
        Err("模型未返回有效译文".into())
    } else {
        Ok(accumulated)
    }
}
