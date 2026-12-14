export type SidebarMode = "open" | "closed";

const MODE_KEY = "noota.sidebarMode";
const RECENT_KEY = "noota.recentCollapsed";

export function loadSidebarMode(): SidebarMode {
  const v = localStorage.getItem(MODE_KEY);
  if (v === "closed" || v === "mini") return "closed";
  return "open";
}

export function saveSidebarMode(mode: SidebarMode) {
  localStorage.setItem(MODE_KEY, mode);
}

export function loadRecentCollapsed(): boolean {
  return localStorage.getItem(RECENT_KEY) === "1";
}

export function saveRecentCollapsed(collapsed: boolean) {
  localStorage.setItem(RECENT_KEY, collapsed ? "1" : "0");
}