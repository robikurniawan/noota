import { invoke } from "@tauri-apps/api/core";

export type FontStyle = "default" | "serif" | "mono";

export type Page = {
  id: string;
  parent_id: string | null;
  title: string;
  icon: string;
  cover: string;
  cover_position_y: number;
  full_width: boolean;
  font_style: FontStyle | string;
  content_json: string;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
};

export type PageSummary = {
  id: string;
  parent_id: string | null;
  title: string;
  icon: string;
  created_at: string;
  updated_at: string;
  child_count: number;
  deleted_at?: string | null;
};

export type SearchHit = {
  id: string;
  title: string;
  icon: string;
  snippet: string;
  match_kind: "title" | "content" | string;
};

export async function getDataDir(): Promise<string> {
  return invoke("get_data_dir");
}

export async function listAllPages(): Promise<PageSummary[]> {
  return invoke("list_all_pages");
}

export async function openPage(id: string): Promise<Page> {
  return invoke("open_page", { id });
}

export async function openHomePage(): Promise<Page> {
  return invoke("open_home_page");
}

export async function createNewPage(opts?: {
  parentId?: string | null;
  title?: string;
  icon?: string;
}): Promise<Page> {
  return invoke("create_new_page", {
    parentId: opts?.parentId ?? null,
    title: opts?.title ?? "Untitled",
    icon: opts?.icon ?? "📄",
  });
}

export async function upsertPage(input: {
  id: string;
  title: string;
  icon: string;
  cover: string;
  coverPositionY?: number;
  fullWidth: boolean;
  fontStyle: string;
  contentJson: string;
  linkedPageIds?: string[];
}): Promise<Page> {
  return invoke("upsert_page", {
    id: input.id,
    title: input.title,
    icon: input.icon,
    cover: input.cover,
    coverPositionY: input.coverPositionY ?? null,
    fullWidth: input.fullWidth,
    fontStyle: input.fontStyle,
    contentJson: input.contentJson,
    linkedPageIds: input.linkedPageIds ?? null,
  });
}

export async function setPageCover(
  id: string,
  sourcePath: string,
): Promise<Page> {
  return invoke("set_page_cover", { id, sourcePath });
}

export async function clearPageCover(id: string): Promise<Page> {
  return invoke("clear_page_cover", { id });
}

export async function relocatePage(
  id: string,
  parentId: string | null,
): Promise<Page> {
  return invoke("relocate_page", { id, parentId });
}

export async function removePage(id: string): Promise<void> {
  return invoke("remove_page", { id });
}

export async function listTrash(): Promise<PageSummary[]> {
  return invoke("list_trash");
}

export async function restoreTrashedPage(id: string): Promise<Page> {
  return invoke("restore_trashed_page", { id });
}

export async function purgeTrashedPage(id: string): Promise<void> {
  return invoke("purge_trashed_page", { id });
}

export async function emptyTrashedPages(): Promise<number> {
  return invoke("empty_trashed_pages");
}

export async function searchAllPages(
  query: string,
  limit = 40,
): Promise<SearchHit[]> {
  return invoke("search_all_pages", { query, limit });
}

export async function readTextFile(path: string): Promise<string> {
  return invoke("read_text_file", { path });
}

export async function writeTextFile(
  path: string,
  contents: string,
): Promise<void> {
  return invoke("write_text_file", { path, contents });
}
