import { convertFileSrc, invoke } from "@tauri-apps/api/core";

export type FileEntry = {
  id: string;
  name: string;
  caption: string;
  mime: string;
  size: number;
  path: string;
  created_at: string;
};

export const FILES_PICK_EVENT = "noota-pick-file";

export type FilePickRequest = { onPick: (file: FileEntry) => void };

export const fileUrl = (f: FileEntry) => convertFileSrc(f.path);
export const isImageFile = (f: Pick<FileEntry, "mime">) =>
  f.mime.startsWith("image/") && f.mime !== "image/heic";

export const listFiles = () => invoke<FileEntry[]>("files_list");
export const updateFile = (id: string, name: string, caption: string) =>
  invoke<FileEntry>("files_update", { id, name, caption });
export const deleteFile = (id: string) => invoke<void>("files_delete", { id });

export async function addFile(file: File): Promise<FileEntry> {
  const data = Array.from(new Uint8Array(await file.arrayBuffer()));
  return invoke<FileEntry>("files_add", {
    data,
    fileName: file.name || "upload.bin",
  });
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Keep the original extension when the display name has none. */
export function withExtension(newName: string, oldName: string): string {
  const ext = oldName.match(/\.[A-Za-z0-9]{1,6}$/)?.[0] || "";
  if (!ext || /\.[A-Za-z0-9]{1,6}$/.test(newName)) return newName;
  return `${newName}${ext}`;
}
