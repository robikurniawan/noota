export type UiTheme = "dark" | "light";

const KEY = "noota.uiTheme";

export function loadUiTheme(): UiTheme {
  const v = localStorage.getItem(KEY);
  return v === "light" ? "light" : "dark";
}

export function saveUiTheme(theme: UiTheme) {
  localStorage.setItem(KEY, theme);
  document.documentElement.dataset.theme = theme;
}