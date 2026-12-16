mod ai;
mod db;
mod files;

use std::fs;
use std::path::PathBuf;

use db::{
    create_page, data_dir_display, delete_page, empty_trash, get_first_root_page, get_page,
    import_cover, list_pages, list_trashed_pages, move_page, permanently_delete_page, restore_page,
    save_page, search_pages, sync_page_links, write_attachment, DbState, Page, PageSummary,
    SearchHit,
};
use tauri::Manager;
use tauri::State;

#[tauri::command]
fn get_data_dir(state: State<'_, DbState>) -> String {
    data_dir_display(&state.data_dir)
}

#[tauri::command]
fn list_all_pages(state: State<'_, DbState>) -> Result<Vec<PageSummary>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    list_pages(&conn)
}

#[tauri::command]
fn open_page(state: State<'_, DbState>, id: String) -> Result<Page, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    get_page(&conn, &id)
}

#[tauri::command]
fn open_home_page(state: State<'_, DbState>) -> Result<Page, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    get_first_root_page(&conn)
}

#[tauri::command]
fn create_new_page(
    state: State<'_, DbState>,
    parent_id: Option<String>,
    title: Option<String>,
    icon: Option<String>,
) -> Result<Page, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    create_page(
        &conn,
        parent_id,
        title.unwrap_or_else(|| "Untitled".into()),
        icon.unwrap_or_else(|| "📄".into()),
    )
}

#[tauri::command]
fn upsert_page(
    state: State<'_, DbState>,
    id: String,
    title: String,
    icon: String,
    cover: String,
    cover_position_y: Option<f64>,
    full_width: bool,
    font_style: String,
    content_json: String,
    linked_page_ids: Option<Vec<String>>,
) -> Result<Page, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let pos = cover_position_y.unwrap_or(50.0);
    let page = save_page(
        &conn,
        &id,
        &title,
        &icon,
        &cover,
        pos,
        full_width,
        &font_style,
        &content_json,
    )?;
    if let Some(links) = linked_page_ids {
        sync_page_links(&conn, &id, links)?;
    }
    Ok(page)
}

#[tauri::command]
fn set_page_cover(
    state: State<'_, DbState>,
    id: String,
    source_path: String,
) -> Result<Page, String> {
    let cover = import_cover(&state.data_dir, &source_path, &id)?;
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let existing = get_page(&conn, &id)?;
    save_page(
        &conn,
        &id,
        &existing.title,
        &existing.icon,
        &cover,
        existing.cover_position_y,
        existing.full_width,
        &existing.font_style,
        &existing.content_json,
    )
}

#[tauri::command]
fn clear_page_cover(state: State<'_, DbState>, id: String) -> Result<Page, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let existing = get_page(&conn, &id)?;
    save_page(
        &conn,
        &id,
        &existing.title,
        &existing.icon,
        "",
        50.0,
        existing.full_width,
        &existing.font_style,
        &existing.content_json,
    )
}

#[tauri::command]
fn write_attachment_file(
    state: State<'_, DbState>,
    data: Vec<u8>,
    file_name: String,
) -> Result<String, String> {
    let path = write_attachment(&state.data_dir, &data, &file_name)?;
    // Keep the Files library in sync with uploads made inside notes.
    if let (Ok(conn), Some(stored)) = (
        state.conn.lock(),
        std::path::Path::new(&path).file_name().and_then(|n| n.to_str()),
    ) {
        let name = if file_name.trim().is_empty() { stored } else { file_name.trim() };
        let _ = files::register_existing(
            &conn,
            stored,
            name,
            data.len() as i64,
            &chrono::Utc::now().to_rfc3339(),
        );
    }
    Ok(path)
}

#[tauri::command]
fn relocate_page(
    state: State<'_, DbState>,
    id: String,
    parent_id: Option<String>,
) -> Result<Page, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    move_page(&conn, &id, parent_id)
}

#[tauri::command]
fn remove_page(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    delete_page(&conn, &id)
}

#[tauri::command]
fn list_trash(state: State<'_, DbState>) -> Result<Vec<PageSummary>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    list_trashed_pages(&conn)
}

#[tauri::command]
fn restore_trashed_page(state: State<'_, DbState>, id: String) -> Result<Page, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    restore_page(&conn, &id)
}

#[tauri::command]
fn purge_trashed_page(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    permanently_delete_page(&conn, &id)
}

#[tauri::command]
fn empty_trashed_pages(state: State<'_, DbState>) -> Result<u64, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    empty_trash(&conn)
}

#[tauri::command]
fn search_all_pages(
    state: State<'_, DbState>,
    query: String,
    limit: Option<i64>,
) -> Result<Vec<SearchHit>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    search_pages(&conn, &query, limit.unwrap_or(40))
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| e.to_string())
}

#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    if let Some(parent) = PathBuf::from(&path).parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&path, contents.as_bytes()).map_err(|e| e.to_string())
}

#[tauri::command]
fn write_binary_file(path: String, data: Vec<u8>) -> Result<(), String> {
    if let Some(parent) = PathBuf::from(&path).parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&path, data).map_err(|e| e.to_string())
}

#[tauri::command]
fn ai_save_key(provider: String, key: String) -> Result<(), String> {
    if key.trim().is_empty() {
        return Err("API key kosong.".into());
    }
    ai::set_key(&provider, &key)
}

#[tauri::command]
fn ai_has_key(provider: String) -> bool {
    ai::has_key(&provider)
}

#[tauri::command]
fn ai_remove_key(provider: String) -> Result<(), String> {
    ai::delete_key(&provider)
}

#[tauri::command]
async fn ai_chat(
    provider: String,
    base_url: String,
    model: String,
    messages: Vec<ai::ChatMessage>,
    needs_key: bool,
) -> Result<String, String> {
    ai::chat(&provider, &base_url, &model, messages, needs_key).await
}

#[tauri::command]
fn files_add(
    state: State<'_, DbState>,
    data: Vec<u8>,
    file_name: String,
) -> Result<files::FileEntry, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    files::add_file(&conn, &state.data_dir, &data, &file_name)
}

#[tauri::command]
fn files_list(state: State<'_, DbState>) -> Result<Vec<files::FileEntry>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    files::list_files(&conn, &state.data_dir)
}

#[tauri::command]
fn files_update(
    state: State<'_, DbState>,
    id: String,
    name: String,
    caption: String,
) -> Result<files::FileEntry, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    files::update_file(&conn, &state.data_dir, &id, &name, &caption)
}

#[tauri::command]
fn files_delete(state: State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    files::delete_file(&conn, &state.data_dir, &id)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            let state = DbState::init().expect("failed to init Noota database");
            app.manage(state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_data_dir,
            list_all_pages,
            open_page,
            open_home_page,
            create_new_page,
            upsert_page,
            set_page_cover,
            clear_page_cover,
            relocate_page,
            remove_page,
            list_trash,
            restore_trashed_page,
            purge_trashed_page,
            empty_trashed_pages,
            search_all_pages,
            read_text_file,
            write_text_file,
            write_attachment_file,
            write_binary_file,
            ai_save_key,
            ai_has_key,
            ai_remove_key,
            ai_chat,
            files_add,
            files_list,
            files_update,
            files_delete,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Noota");
}
