use keyring::Entry;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

const KEYRING_SERVICE: &str = "com.clarity.translator";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutConfig {
    pub selection_translate: String,
    pub input_translate: String,
    pub screenshot_ocr: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineConfig {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub enabled: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub base_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    #[serde(default)]
    pub has_api_key: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub masked_key: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrConfig {
    pub mode: String,
    pub fallback_to_vision: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preferred_vision_engine_id: Option<String>,
}

fn default_logo_style() -> String {
    "monogram".to_string()
}

fn default_close_behavior() -> String {
    "minimize".to_string()
}

fn default_ui_language() -> String {
    "zh-CN".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    pub theme: String,
    #[serde(default)]
    pub translucent_panel: bool,
    #[serde(default = "default_logo_style")]
    pub logo_style: String,
    #[serde(default = "default_close_behavior")]
    pub close_behavior: String,
    #[serde(default = "default_ui_language")]
    pub ui_language: String,
    pub shortcuts: ShortcutConfig,
    pub default_source_lang: String,
    pub default_target_lang: String,
    pub ocr: OcrConfig,
    pub engines: Vec<EngineConfig>,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            theme: "system".to_string(),
            translucent_panel: false,
            logo_style: default_logo_style(),
            close_behavior: default_close_behavior(),
            ui_language: default_ui_language(),
            shortcuts: ShortcutConfig {
                selection_translate: "Alt+D".to_string(),
                input_translate: "Alt+T".to_string(),
                screenshot_ocr: "Alt+S".to_string(),
            },
            default_source_lang: "auto".to_string(),
            default_target_lang: "auto".to_string(),
            ocr: OcrConfig {
                mode: "windows_native".to_string(),
                fallback_to_vision: true,
                preferred_vision_engine_id: Some("gemini".to_string()),
            },
            engines: vec![
                EngineConfig {
                    id: "bing".into(),
                    name: "Bing 翻译".into(),
                    kind: "free_web".into(),
                    enabled: true,
                    base_url: None,
                    model: None,
                    has_api_key: false,
                    masked_key: None,
                },
                EngineConfig {
                    id: "google".into(),
                    name: "Google 翻译".into(),
                    kind: "free_web".into(),
                    enabled: true,
                    base_url: None,
                    model: None,
                    has_api_key: false,
                    masked_key: None,
                },
                EngineConfig {
                    id: "deepseek".into(),
                    name: "DeepSeek".into(),
                    kind: "openai_compatible".into(),
                    enabled: false,
                    base_url: Some("https://api.deepseek.com/v1".into()),
                    model: Some("deepseek-chat".into()),
                    has_api_key: false,
                    masked_key: None,
                },
                EngineConfig {
                    id: "openai".into(),
                    name: "OpenAI".into(),
                    kind: "openai_compatible".into(),
                    enabled: false,
                    base_url: Some("https://api.openai.com/v1".into()),
                    model: Some("gpt-4o-mini".into()),
                    has_api_key: false,
                    masked_key: None,
                },
                EngineConfig {
                    id: "gemini".into(),
                    name: "Gemini".into(),
                    kind: "openai_compatible".into(),
                    enabled: false,
                    base_url: Some("https://generativelanguage.googleapis.com/v1beta/openai".into()),
                    model: Some("gemini-2.5-flash".into()),
                    has_api_key: false,
                    masked_key: None,
                },
                EngineConfig {
                    id: "ollama".into(),
                    name: "Ollama (本地)".into(),
                    kind: "openai_compatible".into(),
                    enabled: false,
                    base_url: Some("http://localhost:11434/v1".into()),
                    model: Some("qwen2.5:7b".into()),
                    has_api_key: false,
                    masked_key: None,
                },
                EngineConfig {
                    id: "custom".into(),
                    name: "自定义模型".into(),
                    kind: "openai_compatible".into(),
                    enabled: false,
                    base_url: Some("https://openrouter.ai/api/v1".into()),
                    model: Some("openai/gpt-4o-mini".into()),
                    has_api_key: false,
                    masked_key: None,
                },
                EngineConfig {
                    id: "freedict".into(),
                    name: "Free Dictionary".into(),
                    kind: "dictionary".into(),
                    enabled: true,
                    base_url: None,
                    model: None,
                    has_api_key: false,
                    masked_key: None,
                },
            ],
        }
    }
}

fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("无法获取配置目录: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("无法创建配置目录: {e}"))?;
    Ok(dir.join("config.json"))
}

pub fn load_config(app: &AppHandle) -> AppConfig {
    let path = match config_path(app) {
        Ok(p) => p,
        Err(_) => return AppConfig::default(),
    };

    let mut cfg = fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<AppConfig>(&s).ok())
        .unwrap_or_default();

    // 兼容旧配置文件：自动补齐新增的自定义模型条目
    if !cfg.engines.iter().any(|e| e.id == "custom") {
        let insert_pos = cfg
            .engines
            .iter()
            .position(|e| e.kind == "dictionary")
            .unwrap_or(cfg.engines.len());
        cfg.engines.insert(
            insert_pos,
            EngineConfig {
                id: "custom".into(),
                name: "自定义模型".into(),
                kind: "openai_compatible".into(),
                enabled: false,
                base_url: Some("https://openrouter.ai/api/v1".into()),
                model: Some("openai/gpt-4o-mini".into()),
                has_api_key: false,
                masked_key: None,
            },
        );
    }

    // 从系统凭据管理器同步掩码状态，绝不在 config.json 中存明文 Key
    for engine in &mut cfg.engines {
        if engine.kind == "openai_compatible" && engine.id != "ollama" {
            if let Ok(Some(secret)) = read_api_key(&engine.id) {
                engine.has_api_key = true;
                engine.masked_key = Some(mask_secret(&secret));
            } else {
                engine.has_api_key = false;
                engine.masked_key = None;
            }
        }
    }

    cfg
}

pub fn save_config(app: &AppHandle, config: &AppConfig) -> Result<(), String> {
    let path = config_path(app)?;
    let mut sanitized = config.clone();
    for engine in &mut sanitized.engines {
        engine.masked_key = None;
    }
    let json = serde_json::to_string_pretty(&sanitized)
        .map_err(|e| format!("序列化配置失败: {e}"))?;
    fs::write(path, json).map_err(|e| format!("写入配置失败: {e}"))
}

pub fn mask_secret(secret: &str) -> String {
    let chars: Vec<char> = secret.chars().collect();
    if chars.len() <= 4 {
        return "••••".to_string();
    }
    let tail: String = chars[chars.len() - 4..].iter().collect();
    format!("••••••{tail}")
}

pub fn save_api_key(engine_id: &str, api_key: &str) -> Result<String, String> {
    let trimmed = api_key.trim();
    if trimmed.is_empty() {
        return Err("API Key 不能为空".to_string());
    }
    let entry = Entry::new(KEYRING_SERVICE, engine_id)
        .map_err(|e| format!("初始化凭据管理器失败: {e}"))?;
    entry
        .set_password(trimmed)
        .map_err(|e| format!("写入凭据管理器失败: {e}"))?;
    Ok(mask_secret(trimmed))
}

pub fn read_api_key(engine_id: &str) -> Result<Option<String>, String> {
    let entry = Entry::new(KEYRING_SERVICE, engine_id)
        .map_err(|e| format!("初始化凭据管理器失败: {e}"))?;
    match entry.get_password() {
        Ok(pw) => Ok(Some(pw)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("读取凭据管理器失败: {e}")),
    }
}

pub fn delete_api_key(engine_id: &str) -> Result<(), String> {
    let entry = Entry::new(KEYRING_SERVICE, engine_id)
        .map_err(|e| format!("初始化凭据管理器失败: {e}"))?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("删除凭据失败: {e}")),
    }
}
