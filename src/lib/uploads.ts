import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { readFile } from "@tauri-apps/plugin-fs";

export async function uploadLocalFile(file: File): Promise<string> {
  const data = Array.from(new Uint8Array(await file.arrayBuffer()));
  const path: string = await invoke("write_attachment_file", {
    data,
    fileName: file.name || "upload.bin",
  });
  return convertFileSrc(path);
}

export async function uploadLocalPath(filePath: string): Promise<string> {
  const bytes = await readFile(filePath);
  const data = Array.from(bytes);
  const fileName = filePath.split(/[/\\]/).pop() || "upload.bin";
  const path: string = await invoke("write_attachment_file", {
    data,
    fileName,
  });
  return convertFileSrc(path);
}

export function isImagePath(path: string): boolean {
  return /\.(png|jpe?g|gif|webp|bmp|svg|heic|heif|avif|tiff?)$/i.test(path);
}
