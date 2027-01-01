use reqwest::Client;
use serde::Serialize;
use serde_json::Value;
use std::time::Duration;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub release_url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub download_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub notes: Option<String>,
}

fn parse_semver(v: &str) -> Vec<u64> {
    v.trim()
        .trim_start_matches(['v', 'V'])
        .split('.')
        .map(|part| {
            part.chars()
                .take_while(|c| c.is_ascii_digit())
                .collect::<String>()
                .parse::<u64>()
                .unwrap_or(0)
        })
        .collect()
}

fn is_newer_version(current: &str, latest: &str) -> bool {
    let cur = parse_semver(current);
    let lat = parse_semver(latest);
    let max_len = cur.len().max(lat.len());
    for i in 0..max_len {
        let a = *cur.get(i).unwrap_or(&0);
        let b = *lat.get(i).unwrap_or(&0);
        if b > a {
            return true;
        }
        if b < a {
            return false;
        }
    }
    false
}

async fn check_via_redirect(client: &Client, current: &str) -> Result<UpdateCheckResult, String> {
    let resp = client
        .get("https://github.com/welt-B/clarity/releases/latest")
        .send()
        .await
        .map_err(|e| format!("检查更新失败: {e}"))?;

    let final_url = resp.url().to_string();
    // 跳转后 URL 形如 https://github.com/welt-B/clarity/releases/tag/v0.1.1
    let tag = final_url
        .rsplit('/')
        .next()
        .filter(|s| s.starts_with('v') || s.starts_with('V') || s.chars().next().is_some_and(|c| c.is_ascii_digit()))
        .ok_or_else(|| "未能从发布页解析最新版本号".to_string())?;
    let latest = tag.trim_start_matches(['v', 'V']).to_string();

    Ok(UpdateCheckResult {
        has_update: is_newer_version(current, &latest),
        current_version: current.to_string(),
        latest_version: latest,
        release_url: final_url,
        download_url: None,
        notes: None,
    })
}

pub async fn check_github_release() -> Result<UpdateCheckResult, String> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let client = Client::builder()
        .timeout(Duration::from_secs(12))
        .user_agent(format!("Clarity/{current}"))
        .build()
        .map_err(|e| format!("初始化网络客户端失败: {e}"))?;

    let resp = client
        .get("https://api.github.com/repos/welt-B/clarity/releases/latest")
        .header("Accept", "application/vnd.github+json")
        .send()
        .await;

    let Ok(resp) = resp else {
        return check_via_redirect(&client, &current).await;
    };

    if !resp.status().is_success() {
        // 未登录 GitHub REST API 在共享代理 IP 下容易触发 403 频率限制，自动切换为 Releases 网页重定向检测
        return check_via_redirect(&client, &current).await;
    }

    let data: Value = resp
        .json()
        .await
        .map_err(|e| format!("解析更新信息失败: {e}"))?;

    let tag = data
        .get("tag_name")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "未找到最新版本号".to_string())?;
    let latest = tag.trim_start_matches(['v', 'V']).to_string();

    let release_url = data
        .get("html_url")
        .and_then(|v| v.as_str())
        .unwrap_or("https://github.com/welt-B/clarity/releases")
        .to_string();

    let download_url = data
        .get("assets")
        .and_then(|a| a.as_array())
        .and_then(|assets| {
            let pick = |predicate: &dyn Fn(&str) -> bool| {
                assets
                    .iter()
                    .find(|item| {
                        item.get("name")
                            .and_then(|n| n.as_str())
                            .map(predicate)
                            .unwrap_or(false)
                    })
                    .and_then(|item| item.get("browser_download_url"))
                    .and_then(|u| u.as_str())
                    .map(|s| s.to_string())
            };

            if cfg!(target_os = "macos") {
                if cfg!(target_arch = "aarch64") {
                    pick(&|n| n.ends_with("aarch64.dmg")).or_else(|| pick(&|n| n.ends_with(".dmg")))
                } else {
                    pick(&|n| n.ends_with("x64.dmg") || n.ends_with("x86_64.dmg"))
                        .or_else(|| pick(&|n| n.ends_with(".dmg")))
                }
            } else {
                pick(&|n| n.ends_with("-setup.exe"))
            }
        });

    let notes = data
        .get("body")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    Ok(UpdateCheckResult {
        has_update: is_newer_version(&current, &latest),
        current_version: current,
        latest_version: latest,
        release_url,
        download_url,
        notes,
    })
}
