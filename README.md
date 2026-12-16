# Noota

**Noota — your offline workspace** 🔰

A Notion-style notes app for macOS. Pages live on your machine (SQLite). No account, no sync server.

Built with **Tauri 2**, **React**, **BlockNote**, and **SQLite**.

<p align="center">
  <img src="public/noota-logo-dark.png" alt="Noota" width="120" />
</p>

## Features

### Pages
- Nested pages in the sidebar, breadcrumbs, and top tabs
- Side peek on click; open full page via double-click or **Open full**
- Cover image (drag to reposition), page icon picker, full-width / compact layout
- Font presets: default, serif, mono — plus per-selection font styles
- Soft-delete trash with restore / purge

### Editor
- BlockNote blocks: headings, lists, tables, quotes, images, code (Atom Dark), callouts
- `/` slash menu — including **Table of Contents**, page links, callouts
- Drag-and-drop images into the page; select an image → **✂ Crop** (free or 1:1 / 4:3 / 16:9 / 3:4)
- Block handle to move blocks
- **Find in page** (`⌘F`): highlights all matches, `↵` / `⇧↵` to jump, match-case toggle
- Table of Contents block: live-updating, numbered (1, 1.1…), click to scroll to the heading
- Spotlight search across pages (`⌘K`-style)

### Files (drive)
- Sidebar → **Files**: upload anything first (button or drag & drop), search, filter images/documents, rename, edit captions, delete
- Select a file → **Tambahkan ke halaman** adds it to any page (current page or another) without leaving Files
- In a note: `/` → **File from Files** inserts the image or file with its name and caption
- With AI on, uploaded images get an automatic name + caption (needs a vision-capable model); also available per file via **✨ Nama & caption AI**

### Export & print
- Export **Markdown**, **HTML**, or **PDF** (A4 / Letter, scale %)
- PDF footer branding + optional dual-color bottom border
- Soft page-divider guides in the editor (aligned to export scale)
- Import Markdown / PDF text into a page
- Generated front/back PDF covers; colors follow the footer's two colors

### AI (optional, off by default)
- ⋯ → **AI**: pick a provider (Grok/xAI, DeepSeek, OpenAI, Claude, Gemini, OpenRouter, Groq, Ollama, or any OpenAI-compatible URL), set model, test the connection
- API keys are stored in the macOS Keychain and never returned to the UI
- Select text → **✨ AI** (fix, shorten, formal, friendly, summarize, translate); `/` → *AI · Ringkas halaman* / *Lanjutkan menulis*
- Only the text you act on is sent to the provider; Ollama keeps everything local

## Requirements

- macOS (Apple Silicon or Intel)
- [Node.js](https://nodejs.org/) 20+
- [Rust](https://rustup.rs/) (for Tauri)

## Develop

```bash
npm install
npm run tauri dev
```

Frontend only (no native shell):

```bash
npm run dev
```

## Build

```bash
npm run tauri build
```

Artifacts land under `src-tauri/target/release/bundle/` (`.app` / `.dmg`).

### Publish macOS DMG to the landing page

Builds the app, then uploads the DMG to [robikurniawan.github.io/noota](https://robikurniawan.github.io/noota/) (versioned + `Noota_latest_aarch64.dmg`) and refreshes the download links.

```bash
npm run release:mac
```

Upload only (after a local build already finished):

```bash
npm run publish:dmg
```

CI: workflow **Release macOS DMG** (`.github/workflows/release-mac.yml`) runs on `v*` tags or manual dispatch. Needs repo secret `PAGES_DEPLOY_KEY` (SSH deploy key with write access to `robikurniawan/robikurniawan.github.io`).

## Data

Local database:

```text
~/Library/Application Support/Noota/noota.db
```

Uploads (covers, images) sit next to that data directory. Everything stays offline by default.

## Project layout

```text
src/                 React UI (editor, sidebar, export, search)
src/lib/             PDF export, settings, page helpers, API wrappers
src-tauri/           Rust shell, SQLite, file I/O
public/              Logos and static assets
```

## Stack

| Layer    | Choice                          |
|----------|---------------------------------|
| Shell    | Tauri 2                         |
| UI       | React 19 + Vite                 |
| Editor   | BlockNote                       |
| Storage  | SQLite (via Tauri commands)     |
| PDF      | jsPDF + pdf.js                  |

## Author

[rkurnwn.dev](https://robikurniawan.github.io) · [GitHub](https://github.com/robikurniawan/noota)

## License

Private / unpublished unless a license file is added.
