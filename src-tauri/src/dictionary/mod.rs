use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DictMeaning {
    pub part_of_speech: String,
    pub definitions: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub example: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DictEntry {
    pub word: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub phonetic: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub audio_url: Option<String>,
    pub meanings: Vec<DictMeaning>,
}

pub fn is_single_english_word(text: &str) -> bool {
    let trimmed = text.trim();
    if trimmed.is_empty() || trimmed.len() > 32 || trimmed.contains(' ') || trimmed.contains('\n') {
        return false;
    }
    trimmed
        .chars()
        .all(|c| c.is_ascii_alphabetic() || c == '-' || c == '\'')
}

pub async fn lookup_free_dictionary(word: &str) -> Result<Option<DictEntry>, String> {
    if !is_single_english_word(word) {
        return Ok(None);
    }

    let client = Client::builder()
        .timeout(Duration::from_secs(8))
        .build()
        .map_err(|e| format!("创建网络客户端失败: {e}"))?;

    let url = format!(
        "https://api.dictionaryapi.dev/api/v2/entries/en/{}",
        word.trim().to_lowercase()
    );
    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("词典请求失败: {e}"))?;

    if resp.status().as_u16() == 404 {
        return Ok(None);
    }
    if !resp.status().is_success() {
        return Err(format!("词典返回 HTTP {}", resp.status()));
    }

    let data: Value = resp
        .json()
        .await
        .map_err(|e| format!("解析词典响应失败: {e}"))?;

    let Some(first) = data.get(0) else {
        return Ok(None);
    };

    let entry_word = first
        .get("word")
        .and_then(|v| v.as_str())
        .unwrap_or(word)
        .to_string();

    let mut phonetic = first
        .get("phonetic")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let mut audio_url: Option<String> = None;

    if let Some(phonetics) = first.get("phonetics").and_then(|v| v.as_array()) {
        for p in phonetics {
            if phonetic.is_none() {
                if let Some(t) = p.get("text").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
                    phonetic = Some(t.to_string());
                }
            }
            if audio_url.is_none() {
                if let Some(a) = p.get("audio").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
                    audio_url = Some(a.to_string());
                }
            }
        }
    }

    let mut meanings = Vec::new();
    if let Some(arr) = first.get("meanings").and_then(|v| v.as_array()) {
        for m in arr.iter().take(4) {
            let pos = m
                .get("partOfSpeech")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let mut defs = Vec::new();
            let mut example: Option<String> = None;

            if let Some(d_arr) = m.get("definitions").and_then(|v| v.as_array()) {
                for d in d_arr.iter().take(2) {
                    if let Some(text) = d.get("definition").and_then(|v| v.as_str()) {
                        defs.push(text.to_string());
                    }
                    if example.is_none() {
                        if let Some(ex) = d.get("example").and_then(|v| v.as_str()) {
                            example = Some(ex.to_string());
                        }
                    }
                }
            }

            if !defs.is_empty() {
                meanings.push(DictMeaning {
                    part_of_speech: pos,
                    definitions: defs,
                    example,
                });
            }
        }
    }

    if meanings.is_empty() {
        return Ok(None);
    }

    Ok(Some(DictEntry {
        word: entry_word,
        phonetic,
        audio_url,
        meanings,
    }))
}
