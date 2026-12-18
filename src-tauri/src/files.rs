//! File library ("drive"): uploaded files live in `attachments/` and are
//! listed here with a display name and optional caption.

use std::fs;
use std::path::Path;

use chrono::Utc;
use rusqlite::{params, Connection};
use serde::Serialize;
use uuid::Uuid;

use crate::db::write_attachment;

#[derive(Debug, Serialize, Clone)]
pub struct FileEntry {
    pub id: String,
    pub name: String,
    pub caption: String,
    pub mime: String,
    pub size: i64,
    pub path: String,
    pub created_at: String,
}

pub fn init_table(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS files (
            id TEXT PRIMARY KEY NOT NULL,
            name TEXT NOT NULL,
            caption TEXT NOT NULL DEFAULT '',
            mime TEXT NOT NULL DEFAULT '',
            size INTEGER NOT NULL DEFAULT 0,
            stored TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_files_created ON files(created_at DESC);
        "#,
    )
    .map_err(|e| e.to_string())
}

fn guess_mime(name: &str) -> &'static str {
    let ext = Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "bmp" => "image/bmp",
        "avif" => "image/avif",
        "heic" | "heif" => "image/heic",
        "pdf" => "application/pdf",
        "txt" | "md" => "text/plain",
        "csv" => "text/csv",
        "json" => "application/json",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "mp4" => "video/mp4",
        "mov" => "video/quicktime",
        "zip" => "application/zip",
        _ => "application/octet-stream",
    }
}

fn row_to_entry(data_dir: &Path, r: &rusqlite::Row) -> rusqlite::Result<FileEntry> {
    let stored: String = r.get(5)?;
    Ok(FileEntry {
        id: r.get(0)?,
        name: r.get(1)?,
        caption: r.get(2)?,
        mime: r.get(3)?,
        size: r.get(4)?,
        path: data_dir.join("attachments").join(stored).display().to_string(),
        created_at: r.get(6)?,
    })
}

pub fn add_file(
    conn: &Connection,
    data_dir: &Path,
    data: &[u8],
    file_name: &str,
) -> Result<FileEntry, String> {
    let full = write_attachment(data_dir, data, file_name)?;
    let stored = Path::new(&full)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or_default()
        .to_string();
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    let name = if file_name.trim().is_empty() { "file" } else { file_name.trim() };
    conn.execute(
        "INSERT INTO files (id, name, caption, mime, size, stored, created_at)
         VALUES (?1, ?2, '', ?3, ?4, ?5, ?6)",
        params![id, name, guess_mime(name), data.len() as i64, stored, now],
    )
    .map_err(|e| e.to_string())?;
    get_file(conn, data_dir, &id)
}

pub fn get_file(conn: &Connection, data_dir: &Path, id: &str) -> Result<FileEntry, String> {
    conn.query_row(
        "SELECT id, name, caption, mime, size, stored, created_at FROM files WHERE id = ?1",
        params![id],
        |r| row_to_entry(data_dir, r),
    )
    .map_err(|e| e.to_string())
}

/// Record a file that already sits in `attachments/` (no copy).
pub fn register_existing(
    conn: &Connection,
    stored: &str,
    name: &str,
    size: i64,
    created_at: &str,
) -> Result<(), String> {
    let exists: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM files WHERE stored = ?1",
            params![stored],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;
    if exists > 0 {
        return Ok(());
    }
    conn.execute(
        "INSERT INTO files (id, name, caption, mime, size, stored, created_at)
         VALUES (?1, ?2, '', ?3, ?4, ?5, ?6)",
        params![
            Uuid::new_v4().to_string(),
            name,
            guess_mime(stored),
            size,
            stored,
            created_at
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

/// Pick up files in `attachments/` that are not in the library yet
/// (older uploads, images dropped into notes, crops).
pub fn sync_attachments(conn: &Connection, data_dir: &Path) -> Result<(), String> {
    let dir = data_dir.join("attachments");
    let Ok(read) = fs::read_dir(&dir) else {
        return Ok(());
    };
    for item in read.flatten() {
        let path = item.path();
        if !path.is_file() {
            continue;
        }
        let Some(stored) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if stored.starts_with('.') {
            continue;
        }
        let meta = item.metadata().ok();
        let size = meta.as_ref().map(|m| m.len() as i64).unwrap_or(0);
        let created = meta
            .and_then(|m| m.created().or_else(|_| m.modified()).ok())
            .map(|t| chrono::DateTime::<Utc>::from(t).to_rfc3339())
            .unwrap_or_else(|| Utc::now().to_rfc3339());
        register_existing(conn, stored, stored, size, &created)?;
    }
    Ok(())
}

pub fn list_files(conn: &Connection, data_dir: &Path) -> Result<Vec<FileEntry>, String> {
    sync_attachments(conn, data_dir)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, name, caption, mime, size, stored, created_at
             FROM files ORDER BY created_at DESC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| row_to_entry(data_dir, r))
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

pub fn update_file(
    conn: &Connection,
    data_dir: &Path,
    id: &str,
    name: &str,
    caption: &str,
) -> Result<FileEntry, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("File name cannot be empty.".into());
    }
    conn.execute(
        "UPDATE files SET name = ?2, caption = ?3 WHERE id = ?1",
        params![id, name, caption.trim()],
    )
    .map_err(|e| e.to_string())?;
    get_file(conn, data_dir, id)
}

pub fn delete_file(conn: &Connection, data_dir: &Path, id: &str) -> Result<(), String> {
    let entry = get_file(conn, data_dir, id)?;
    // Keep the file on disk if a page still points at it — otherwise images
    // in notes go blank after a Files delete + app restart.
    let stored = Path::new(&entry.path)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or_default();
    let still_used: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM pages
             WHERE content_json LIKE ?1 OR content_json LIKE ?2",
            params![
                format!("%{}%", entry.path.replace('\\', "\\\\")),
                format!("%{stored}%")
            ],
            |r| r.get(0),
        )
        .unwrap_or(0);
    conn.execute("DELETE FROM files WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    if still_used == 0 {
        let _ = fs::remove_file(&entry.path);
    }
    Ok(())
}
