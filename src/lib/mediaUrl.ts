import { convertFileSrc } from "@tauri-apps/api/core";

/**
 * Media in page JSON should be stored as absolute filesystem paths (like covers).
 * Storing convertFileSrc() / asset:// URLs is fragile across restarts.
 */

function isExternalWebUrl(value: string): boolean {
  return (
    /^https?:\/\//i.test(value) &&
    !/^(https?:\/\/asset\.localhost\/)/i.test(value)
  );
}

/** Pull an absolute filesystem path out of a stored value or asset URL. */
export function extractFsPath(value: string): string | null {
  if (!value) return null;
  if (value.startsWith("data:") || value.startsWith("blob:")) return null;
  if (isExternalWebUrl(value)) return null;

  if (value.startsWith("/") && !value.startsWith("//")) return value;
  if (/^[A-Za-z]:[\\/]/.test(value)) return value;

  const m = value.match(
    /^(?:asset:\/\/localhost\/|https?:\/\/asset\.localhost\/)([^?#]+)/i,
  );
  if (!m) return null;

  let path = decodeURIComponent(m[1]);
  // Older encodings sometimes drop the leading slash after decode.
  if (!path.startsWith("/") && !/^[A-Za-z]:[\\/]/.test(path)) {
    path = `/${path}`;
  }
  return path;
}

/** URL safe to put on <img src> / BlockNote during a session. */
export function toDisplayUrl(stored: string): string {
  if (!stored) return stored;
  if (stored.startsWith("data:") || stored.startsWith("blob:")) return stored;
  if (isExternalWebUrl(stored)) return stored;

  const path = extractFsPath(stored);
  if (!path) return stored;
  try {
    return convertFileSrc(path);
  } catch {
    return stored;
  }
}

/** Value safe to persist in SQLite across app restarts. */
export function toStoredPath(urlOrPath: string): string {
  if (!urlOrPath) return urlOrPath;
  if (urlOrPath.startsWith("data:") || urlOrPath.startsWith("blob:")) {
    return urlOrPath;
  }
  if (isExternalWebUrl(urlOrPath)) return urlOrPath;
  return extractFsPath(urlOrPath) ?? urlOrPath;
}

type BlockLike = {
  props?: { url?: string; [k: string]: unknown };
  children?: BlockLike[];
  [k: string]: unknown;
};

function mapBlockUrls(
  blocks: BlockLike[],
  mapUrl: (url: string) => string,
): BlockLike[] {
  return blocks.map((block) => {
    if (!block || typeof block !== "object") return block;
    const next: BlockLike = { ...block };
    if (block.props && typeof block.props === "object") {
      const props = { ...block.props };
      if (typeof props.url === "string" && props.url) {
        props.url = mapUrl(props.url);
      }
      next.props = props;
    }
    if (Array.isArray(block.children) && block.children.length) {
      next.children = mapBlockUrls(block.children, mapUrl);
    }
    return next;
  });
}

/** Rewrite image/file block URLs for the editor (fresh asset URLs). */
export function mediaUrlsForDisplay<T>(blocks: T[]): T[] {
  return mapBlockUrls(blocks as BlockLike[], toDisplayUrl) as T[];
}

/** Rewrite image/file block URLs for SQLite (absolute paths). */
export function mediaUrlsForStorage<T>(blocks: T[]): T[] {
  return mapBlockUrls(blocks as BlockLike[], toStoredPath) as T[];
}

export function stringifyBlocksForStorage(blocks: unknown[]): string {
  return JSON.stringify(mediaUrlsForStorage(blocks));
}
