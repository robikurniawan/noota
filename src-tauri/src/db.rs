use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use chrono::Local;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Page {
    pub id: String,
    pub parent_id: Option<String>,
    pub title: String,
    pub icon: String,
    pub cover: String,
    pub cover_position_y: f64,
    pub full_width: bool,
    pub font_style: String,
    pub content_json: String,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PageSummary {
    pub id: String,
    pub parent_id: Option<String>,
    pub title: String,
    pub icon: String,
    pub created_at: String,
    pub updated_at: String,
    pub child_count: i64,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchHit {
    pub id: String,
    pub title: String,
    pub icon: String,
    pub snippet: String,
    pub match_kind: String,
}

pub struct DbState {
    pub conn: Mutex<Connection>,
    pub data_dir: PathBuf,
}

impl DbState {
    pub fn init() -> Result<Self, String> {
        let data_dir = dirs::data_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("Noota");
        fs::create_dir_all(data_dir.join("attachments")).map_err(|e| e.to_string())?;
        fs::create_dir_all(data_dir.join("covers")).map_err(|e| e.to_string())?;

        let db_path = data_dir.join("noota.db");
        let conn = Connection::open(&db_path).map_err(|e| e.to_string())?;
        conn.execute_batch(
            r#"
            PRAGMA journal_mode = WAL;
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS pages (
                id TEXT PRIMARY KEY NOT NULL,
                parent_id TEXT,
                title TEXT NOT NULL DEFAULT 'Untitled',
                icon TEXT NOT NULL DEFAULT '📄',
                cover TEXT NOT NULL DEFAULT '',
                full_width INTEGER NOT NULL DEFAULT 0,
                font_style TEXT NOT NULL DEFAULT 'default',
                content_json TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY(parent_id) REFERENCES pages(id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS idx_pages_parent ON pages(parent_id);
            CREATE INDEX IF NOT EXISTS idx_pages_updated ON pages(updated_at DESC);

            CREATE TABLE IF NOT EXISTS page_links (
                from_page_id TEXT NOT NULL,
                to_page_id TEXT NOT NULL,
                PRIMARY KEY (from_page_id, to_page_id),
                FOREIGN KEY(from_page_id) REFERENCES pages(id) ON DELETE CASCADE,
                FOREIGN KEY(to_page_id) REFERENCES pages(id) ON DELETE CASCADE
            );
            "#,
        )
        .map_err(|e| e.to_string())?;

        crate::files::init_table(&conn)?;
        migrate_columns(&conn)?;
        migrate_media_urls_to_paths(&conn)?;
        let _ = conn.execute_batch("DROP TABLE IF EXISTS notes;");

        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM pages", [], |r| r.get(0))
            .map_err(|e| e.to_string())?;
        if count == 0 {
            seed_starter_pages(&conn)?;
        }

        Ok(Self {
            conn: Mutex::new(conn),
            data_dir,
        })
    }
}

fn migrate_columns(conn: &Connection) -> Result<(), String> {
    let cols = existing_columns(conn, "pages")?;
    let add = |name: &str, ddl: &str| -> Result<(), String> {
        if !cols.iter().any(|c| c == name) {
            conn.execute_batch(&format!("ALTER TABLE pages ADD COLUMN {ddl};"))
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    };
    add("cover", "cover TEXT NOT NULL DEFAULT ''")?;
    add("full_width", "full_width INTEGER NOT NULL DEFAULT 0")?;
    add("font_style", "font_style TEXT NOT NULL DEFAULT 'default'")?;
    add(
        "cover_position_y",
        "cover_position_y REAL NOT NULL DEFAULT 50",
    )?;
    add("deleted_at", "deleted_at TEXT")?;
    Ok(())
}

/// Older builds stored convertFileSrc() asset:// URLs in page JSON. Those can
/// stop loading after restart. Persist absolute filesystem paths instead (same
/// pattern as page covers).
fn migrate_media_urls_to_paths(conn: &Connection) -> Result<(), String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, content_json FROM pages
             WHERE content_json LIKE '%asset://%'
                OR content_json LIKE '%asset.localhost%'",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .map_err(|e| e.to_string())?;

    let mut updates: Vec<(String, String)> = Vec::new();
    for row in rows {
        let (id, json) = row.map_err(|e| e.to_string())?;
        let Ok(mut value) = serde_json::from_str::<serde_json::Value>(&json) else {
            continue;
        };
        if rewrite_media_urls(&mut value) {
            updates.push((id, value.to_string()));
        }
    }
    drop(stmt);

    for (id, json) in updates {
        conn.execute(
            "UPDATE pages SET content_json = ?2 WHERE id = ?1",
            params![id, json],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn extract_fs_path(url: &str) -> Option<String> {
    if url.is_empty() {
        return None;
    }
    if url.starts_with('/') && !url.starts_with("//") {
        return Some(url.to_string());
    }
    if url.len() >= 3
        && url.as_bytes()[0].is_ascii_alphabetic()
        && url.as_bytes()[1] == b':'
        && (url.as_bytes()[2] == b'\\' || url.as_bytes()[2] == b'/')
    {
        return Some(url.to_string());
    }

    let encoded = url
        .strip_prefix("asset://localhost/")
        .or_else(|| url.strip_prefix("https://asset.localhost/"))
        .or_else(|| url.strip_prefix("http://asset.localhost/"))?;
    let encoded = encoded.split(['?', '#']).next().unwrap_or(encoded);
    let path = urlencoding_decode(encoded)?;
    if path.starts_with('/')
        || (path.len() >= 3
            && path.as_bytes()[0].is_ascii_alphabetic()
            && path.as_bytes()[1] == b':')
    {
        Some(path)
    } else {
        Some(format!("/{path}"))
    }
}

fn urlencoding_decode(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'%' if i + 2 < bytes.len() => {
                let h = || -> Option<u8> {
                    let a = (bytes[i + 1] as char).to_digit(16)? as u8;
                    let b = (bytes[i + 2] as char).to_digit(16)? as u8;
                    Some((a << 4) | b)
                };
                out.push(h()?);
                i += 3;
            }
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            c => {
                out.push(c);
                i += 1;
            }
        }
    }
    String::from_utf8(out).ok()
}

fn rewrite_media_urls(value: &mut serde_json::Value) -> bool {
    let mut changed = false;
    match value {
        serde_json::Value::Object(map) => {
            if let Some(props) = map.get_mut("props") {
                if let Some(obj) = props.as_object_mut() {
                    if let Some(url_val) = obj.get("url").cloned() {
                        if let Some(url) = url_val.as_str() {
                            if let Some(path) = extract_fs_path(url) {
                                if path != url {
                                    obj.insert("url".into(), serde_json::Value::String(path));
                                    changed = true;
                                }
                            }
                        }
                    }
                }
            }
            for child in map.values_mut() {
                if rewrite_media_urls(child) {
                    changed = true;
                }
            }
        }
        serde_json::Value::Array(items) => {
            for item in items {
                if rewrite_media_urls(item) {
                    changed = true;
                }
            }
        }
        _ => {}
    }
    changed
}

fn existing_columns(conn: &Connection, table: &str) -> Result<Vec<String>, String> {
    let mut stmt = conn
        .prepare(&format!("PRAGMA table_info({table})"))
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| row.get::<_, String>(1))
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

fn now() -> String {
    Local::now().to_rfc3339()
}

fn seed_starter_pages(conn: &Connection) -> Result<(), String> {
    let ts = now();
    let home_id = Uuid::new_v4().to_string();
    let ideas_id = Uuid::new_v4().to_string();

    conn.execute(
        "INSERT INTO pages (id, parent_id, title, icon, cover, full_width, font_style, content_json, created_at, updated_at)
         VALUES (?1, NULL, ?2, ?3, '', 0, 'default', '[]', ?4, ?5)",
        params![home_id, "Getting started", "🏠", ts, ts],
    )
    .map_err(|e| e.to_string())?;

    conn.execute(
        "INSERT INTO pages (id, parent_id, title, icon, cover, full_width, font_style, content_json, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, '', 0, 'default', '[]', ?5, ?6)",
        params![ideas_id, home_id, "Ideas", "💡", ts, ts],
    )
    .map_err(|e| e.to_string())?;

    Ok(())
}

fn map_page(row: &rusqlite::Row<'_>) -> rusqlite::Result<Page> {
    Ok(Page {
        id: row.get(0)?,
        parent_id: row.get(1)?,
        title: row.get(2)?,
        icon: row.get(3)?,
        cover: row.get(4)?,
        cover_position_y: row.get(5)?,
        full_width: row.get::<_, i64>(6)? != 0,
        font_style: row.get(7)?,
        content_json: row.get(8)?,
        created_at: row.get(9)?,
        updated_at: row.get(10)?,
        deleted_at: row.get(11)?,
    })
}

const PAGE_SELECT: &str =
    "SELECT id, parent_id, title, icon, cover, cover_position_y, full_width, font_style, content_json, created_at, updated_at, deleted_at FROM pages";

pub fn list_pages(conn: &Connection) -> Result<Vec<PageSummary>, String> {
    list_pages_filtered(conn, false)
}

pub fn list_trashed_pages(conn: &Connection) -> Result<Vec<PageSummary>, String> {
    list_pages_filtered(conn, true)
}

fn list_pages_filtered(conn: &Connection, trashed: bool) -> Result<Vec<PageSummary>, String> {
    let where_clause = if trashed {
        "WHERE p.deleted_at IS NOT NULL"
    } else {
        "WHERE p.deleted_at IS NULL"
    };
    let mut stmt = conn
        .prepare(&format!(
            "SELECT p.id, p.parent_id, p.title, p.icon, p.created_at, p.updated_at,
                    (SELECT COUNT(*) FROM pages c WHERE c.parent_id = p.id AND c.deleted_at IS NULL) AS child_count,
                    p.deleted_at
             FROM pages p
             {where_clause}
             ORDER BY {}",
            if trashed {
                "p.deleted_at DESC"
            } else {
                "p.created_at ASC"
            }
        ))
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |row| {
            Ok(PageSummary {
                id: row.get(0)?,
                parent_id: row.get(1)?,
                title: row.get(2)?,
                icon: row.get(3)?,
                created_at: row.get(4)?,
                updated_at: row.get(5)?,
                child_count: row.get(6)?,
                deleted_at: row.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

pub fn get_page(conn: &Connection, id: &str) -> Result<Page, String> {
    conn.query_row(
        &format!("{PAGE_SELECT} WHERE id = ?1"),
        params![id],
        map_page,
    )
    .map_err(|e| e.to_string())
}

pub fn get_first_root_page(conn: &Connection) -> Result<Page, String> {
    let id: Option<String> = conn
        .query_row(
            "SELECT id FROM pages WHERE parent_id IS NULL AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1",
            [],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    match id {
        Some(id) => get_page(conn, &id),
        None => {
            seed_starter_pages(conn)?;
            let id: String = conn
                .query_row(
                    "SELECT id FROM pages WHERE parent_id IS NULL AND deleted_at IS NULL ORDER BY created_at ASC LIMIT 1",
                    [],
                    |r| r.get(0),
                )
                .map_err(|e| e.to_string())?;
            get_page(conn, &id)
        }
    }
}

pub fn create_page(
    conn: &Connection,
    parent_id: Option<String>,
    title: String,
    icon: String,
) -> Result<Page, String> {
    if let Some(ref pid) = parent_id {
        let exists: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM pages WHERE id = ?1",
                params![pid],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;
        if exists == 0 {
            return Err("Parent page not found".into());
        }
    }

    let ts = now();
    let page = Page {
        id: Uuid::new_v4().to_string(),
        parent_id,
        title: if title.trim().is_empty() {
            "Untitled".into()
        } else {
            title
        },
        icon: if icon.trim().is_empty() {
            "📄".into()
        } else {
            icon
        },
        cover: String::new(),
        cover_position_y: 50.0,
        full_width: true,
        font_style: "default".into(),
        content_json: "[]".into(),
        created_at: ts.clone(),
        updated_at: ts,
        deleted_at: None,
    };

    conn.execute(
        "INSERT INTO pages (id, parent_id, title, icon, cover, cover_position_y, full_width, font_style, content_json, created_at, updated_at, deleted_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, NULL)",
        params![
            page.id,
            page.parent_id,
            page.title,
            page.icon,
            page.cover,
            page.cover_position_y,
            page.full_width as i64,
            page.font_style,
            page.content_json,
            page.created_at,
            page.updated_at
        ],
    )
    .map_err(|e| e.to_string())?;

    Ok(page)
}

pub fn save_page(
    conn: &Connection,
    id: &str,
    title: &str,
    icon: &str,
    cover: &str,
    cover_position_y: f64,
    full_width: bool,
    font_style: &str,
    content_json: &str,
) -> Result<Page, String> {
    let ts = now();
    let font = match font_style {
        "serif" | "mono" | "default" => font_style,
        _ => "default",
    };
    let pos = cover_position_y.clamp(0.0, 100.0);
    conn.execute(
        "UPDATE pages SET title = ?1, icon = ?2, cover = ?3, cover_position_y = ?4, full_width = ?5, font_style = ?6, content_json = ?7, updated_at = ?8 WHERE id = ?9",
        params![
            title,
            icon,
            cover,
            pos,
            full_width as i64,
            font,
            content_json,
            ts,
            id
        ],
    )
    .map_err(|e| e.to_string())?;
    get_page(conn, id)
}

pub fn move_page(
    conn: &Connection,
    id: &str,
    parent_id: Option<String>,
) -> Result<Page, String> {
    if parent_id.as_deref() == Some(id) {
        return Err("Page cannot be its own parent".into());
    }
    if let Some(ref pid) = parent_id {
        let mut cursor = Some(pid.clone());
        while let Some(current) = cursor {
            if current == id {
                return Err("Cannot move a page under its descendant".into());
            }
            cursor = conn
                .query_row(
                    "SELECT parent_id FROM pages WHERE id = ?1",
                    params![current],
                    |r| r.get::<_, Option<String>>(0),
                )
                .optional()
                .map_err(|e| e.to_string())?
                .flatten();
        }
    }

    let ts = now();
    conn.execute(
        "UPDATE pages SET parent_id = ?1, updated_at = ?2 WHERE id = ?3",
        params![parent_id, ts, id],
    )
    .map_err(|e| e.to_string())?;
    get_page(conn, id)
}

pub fn delete_page(conn: &Connection, id: &str) -> Result<(), String> {
    soft_delete_page(conn, id)
}

pub fn soft_delete_page(conn: &Connection, id: &str) -> Result<(), String> {
    let ts = now();
    let mut ids = vec![id.to_string()];
    let mut i = 0;
    while i < ids.len() {
        let cur = ids[i].clone();
        let mut stmt = conn
            .prepare(
                "SELECT id FROM pages WHERE parent_id = ?1 AND deleted_at IS NULL",
            )
            .map_err(|e| e.to_string())?;
        let children = stmt
            .query_map(params![cur], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        for child in children {
            ids.push(child.map_err(|e| e.to_string())?);
        }
        i += 1;
    }
    for page_id in ids {
        conn.execute(
            "UPDATE pages SET deleted_at = ?1, updated_at = ?1 WHERE id = ?2 AND deleted_at IS NULL",
            params![ts, page_id],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn restore_page(conn: &Connection, id: &str) -> Result<Page, String> {
    let page = get_page(conn, id)?;
    let ts = now();
    // Restore this page; if parent is trashed/missing, move to root.
    let new_parent: Option<String> = match &page.parent_id {
        Some(pid) => {
            let parent_deleted: Option<Option<String>> = conn
                .query_row(
                    "SELECT deleted_at FROM pages WHERE id = ?1",
                    params![pid],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?;
            match parent_deleted {
                Some(None) => Some(pid.clone()),
                _ => None,
            }
        }
        None => None,
    };
    conn.execute(
        "UPDATE pages SET deleted_at = NULL, parent_id = ?1, updated_at = ?2 WHERE id = ?3",
        params![new_parent, ts, id],
    )
    .map_err(|e| e.to_string())?;
    get_page(conn, id)
}

pub fn permanently_delete_page(conn: &Connection, id: &str) -> Result<(), String> {
    conn.execute("DELETE FROM pages WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn empty_trash(conn: &Connection) -> Result<u64, String> {
    let n = conn
        .execute("DELETE FROM pages WHERE deleted_at IS NOT NULL", [])
        .map_err(|e| e.to_string())?;
    Ok(n as u64)
}

pub fn search_pages(conn: &Connection, query: &str, limit: i64) -> Result<Vec<SearchHit>, String> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(vec![]);
    }
    let like = format!("%{}%", q.to_lowercase());
    let mut stmt = conn
        .prepare(
            "SELECT id, title, icon, content_json FROM pages
             WHERE deleted_at IS NULL
               AND (
                 lower(title) LIKE ?1
                 OR lower(content_json) LIKE ?1
               )
             ORDER BY
               CASE WHEN lower(title) LIKE ?1 THEN 0 ELSE 1 END,
               updated_at DESC
             LIMIT ?2",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![like, limit], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
            ))
        })
        .map_err(|e| e.to_string())?;

    let needle = q.to_lowercase();
    let mut out = Vec::new();
    for row in rows {
        let (id, title, icon, content_json) = row.map_err(|e| e.to_string())?;
        let title_l = title.to_lowercase();
        let in_title = title_l.contains(&needle);
        let plain = flatten_content_approx(&content_json);
        let in_body = plain.to_lowercase().contains(&needle);
        if !in_title && !in_body {
            continue;
        }
        let snippet = if in_title && !in_body {
            title.clone()
        } else {
            snippet_around(&plain, &needle, 56)
        };
        out.push(SearchHit {
            id,
            title,
            icon,
            snippet,
            match_kind: if in_title { "title".into() } else { "content".into() },
        });
    }
    Ok(out)
}

fn flatten_content_approx(content_json: &str) -> String {
    // Cheap extract of "text":"..." fields from BlockNote JSON.
    let mut out = String::new();
    let bytes = content_json.as_bytes();
    let key = b"\"text\":\"";
    let mut i = 0;
    while i + key.len() < bytes.len() {
        if &bytes[i..i + key.len()] == key {
            i += key.len();
            while i < bytes.len() {
                let b = bytes[i];
                if b == b'\\' && i + 1 < bytes.len() {
                    out.push(bytes[i + 1] as char);
                    i += 2;
                    continue;
                }
                if b == b'"' {
                    out.push(' ');
                    break;
                }
                out.push(b as char);
                i += 1;
            }
        } else {
            i += 1;
        }
    }
    out
}

fn snippet_around(text: &str, needle: &str, radius: usize) -> String {
    let lower = text.to_lowercase();
    let idx = lower.find(needle).unwrap_or(0);
    let start = idx.saturating_sub(radius);
    let end = (idx + needle.len() + radius).min(text.len());
    let mut s = String::new();
    if start > 0 {
        s.push('…');
    }
    s.push_str(text.get(start..end).unwrap_or("").trim());
    if end < text.len() {
        s.push('…');
    }
    s
}

pub fn sync_page_links(
    conn: &Connection,
    from_page_id: &str,
    to_page_ids: Vec<String>,
) -> Result<(), String> {
    conn.execute(
        "DELETE FROM page_links WHERE from_page_id = ?1",
        params![from_page_id],
    )
    .map_err(|e| e.to_string())?;

    for to_id in to_page_ids {
        if to_id == from_page_id {
            continue;
        }
        let exists: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM pages WHERE id = ?1",
                params![to_id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if exists == 0 {
            continue;
        }
        conn.execute(
            "INSERT OR IGNORE INTO page_links (from_page_id, to_page_id) VALUES (?1, ?2)",
            params![from_page_id, to_id],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn import_cover(data_dir: &Path, source_path: &str, page_id: &str) -> Result<String, String> {
    let src = PathBuf::from(source_path);
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("jpg");
    let dest = data_dir
        .join("covers")
        .join(format!("{page_id}.{ext}"));
    fs::copy(&src, &dest).map_err(|e| e.to_string())?;
    Ok(dest.display().to_string())
}

pub fn write_attachment(data_dir: &Path, data: &[u8], file_name: &str) -> Result<String, String> {
    let ext = Path::new(file_name)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("bin");
    let dest = data_dir
        .join("attachments")
        .join(format!("{}.{}", Uuid::new_v4(), ext));
    fs::write(&dest, data).map_err(|e| e.to_string())?;
    Ok(dest.display().to_string())
}

pub fn data_dir_display(data_dir: &PathBuf) -> String {
    data_dir.display().to_string()
}
