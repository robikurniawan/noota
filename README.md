# Noota

Offline Notion-style **pages** for macOS — Tauri 2 + React + BlockNote + SQLite.

## Model

- Konten = **page**, bukan per tanggal
- Page bisa punya **sub-page** (nested di sidebar)
- Di editor, ketik `/` → pilih **Link · …** untuk memanggil page lain
- Autosave lokal (SQLite), offline by default

## Jalankan

```bash
npm install
npm run tauri dev
```

## Data

`~/Library/Application Support/Noota/noota.db`

## Sudah ada

- Sidebar pages + search + **resize**
- Nested pages + breadcrumbs
- Tabs di atas
- Side peek saat buka page (klik), full via double-click / Open full
- Cover image, full width / compact, ganti font (default/serif/mono)
- Callout block (`/ callout`)
- Page link block antar halaman
- Import / export Markdown di menu `⋯`

## Menyusul

- TOC, icon picker UI lebih kaya
- Export/import PDF & DOCX
- Drag-and-drop reorder / move page
