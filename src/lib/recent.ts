const KEY = "noota.recentPages";
const MAX = 5;

export function loadRecentPageIds(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === "string").slice(0, MAX);
  } catch {
    return [];
  }
}

export function rememberRecentPage(id: string) {
  const next = [id, ...loadRecentPageIds().filter((x) => x !== id)].slice(0, MAX);
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}