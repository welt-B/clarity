use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryResultItem {
    pub engine_id: String,
    pub engine_name: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub id: i64,
    pub source_text: String,
    pub source_lang: String,
    pub target_lang: String,
    pub origin: String,
    pub results: Vec<HistoryResultItem>,
    pub created_at: String,
}

fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("无法获取数据目录: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("无法创建数据目录: {e}"))?;
    Ok(dir.join("history.db"))
}

fn open_conn(app: &AppHandle) -> Result<Connection, String> {
    let path = db_path(app)?;
    let conn = Connection::open(path).map_err(|e| format!("打开历史数据库失败: {e}"))?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS history (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            source_text  TEXT NOT NULL,
            source_lang  TEXT NOT NULL,
            target_lang  TEXT NOT NULL,
            origin       TEXT NOT NULL CHECK (origin IN ('selection', 'input', 'ocr')),
            results_json TEXT NOT NULL,
            created_at   TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
        );
        CREATE INDEX IF NOT EXISTS idx_history_created_at ON history(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_history_source_text ON history(source_text);",
    )
    .map_err(|e| format!("初始化历史表失败: {e}"))?;
    Ok(conn)
}

pub fn init_db(app: &AppHandle) {
    let _ = open_conn(app);
}

pub fn insert_entry(
    app: &AppHandle,
    source_text: &str,
    source_lang: &str,
    target_lang: &str,
    origin: &str,
    results: &[HistoryResultItem],
) -> Result<(), String> {
    let trimmed = source_text.trim();
    if trimmed.is_empty() || results.is_empty() {
        return Ok(());
    }
    let normalized_origin = match origin {
        "selection" | "ocr" => origin,
        _ => "input",
    };
    let json = serde_json::to_string(results).map_err(|e| format!("序列化历史结果失败: {e}"))?;
    let conn = open_conn(app)?;
    conn.execute(
        "INSERT INTO history (source_text, source_lang, target_lang, origin, results_json)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![trimmed, source_lang, target_lang, normalized_origin, json],
    )
    .map_err(|e| format!("写入历史记录失败: {e}"))?;
    Ok(())
}

pub fn list_entries(
    app: &AppHandle,
    query: Option<&str>,
    origin_filter: Option<&str>,
    limit: Option<i64>,
) -> Result<Vec<HistoryEntry>, String> {
    let conn = open_conn(app)?;
    let lim = limit.unwrap_or(100).clamp(1, 500);
    let q_like = query
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(|s| format!("%{s}%"));
    let orig = origin_filter
        .map(|s| s.trim())
        .filter(|s| matches!(*s, "selection" | "input" | "ocr"));

    let mut sql = String::from(
        "SELECT id, source_text, source_lang, target_lang, origin, results_json, created_at
         FROM history WHERE 1=1",
    );
    let mut param_values: Vec<String> = Vec::new();

    if let Some(like) = q_like {
        sql.push_str(" AND (source_text LIKE ? OR results_json LIKE ?)");
        param_values.push(like.clone());
        param_values.push(like);
    }
    if let Some(o) = orig {
        sql.push_str(" AND origin = ?");
        param_values.push(o.to_string());
    }
    sql.push_str(" ORDER BY id DESC LIMIT ");
    sql.push_str(&lim.to_string());

    let mut stmt = conn
        .prepare(&sql)
        .map_err(|e| format!("查询历史记录失败: {e}"))?;

    let rows = stmt
        .query_map(rusqlite::params_from_iter(param_values.iter()), |row| {
            let results_json: String = row.get(5)?;
            let results: Vec<HistoryResultItem> =
                serde_json::from_str(&results_json).unwrap_or_default();
            Ok(HistoryEntry {
                id: row.get(0)?,
                source_text: row.get(1)?,
                source_lang: row.get(2)?,
                target_lang: row.get(3)?,
                origin: row.get(4)?,
                results,
                created_at: row.get(6)?,
            })
        })
        .map_err(|e| format!("读取历史记录失败: {e}"))?;

    let mut out = Vec::new();
    for r in rows.flatten() {
        out.push(r);
    }
    Ok(out)
}

pub fn delete_entry(app: &AppHandle, id: i64) -> Result<(), String> {
    let conn = open_conn(app)?;
    conn.execute("DELETE FROM history WHERE id = ?1", params![id])
        .map_err(|e| format!("删除历史记录失败: {e}"))?;
    Ok(())
}

pub fn clear_entries(app: &AppHandle) -> Result<(), String> {
    let conn = open_conn(app)?;
    conn.execute("DELETE FROM history", [])
        .map_err(|e| format!("清空历史记录失败: {e}"))?;
    Ok(())
}
