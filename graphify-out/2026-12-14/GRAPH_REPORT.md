# Graph Report - noota  (2026-12-14)

## Corpus Check
- 34 files · ~150,648 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 330 nodes · 660 edges · 17 communities
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 22 edges (avg confidence: 0.79)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `bd9db5a7`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- App.tsx
- db.rs
- tauri.conf.json
- lib.rs
- dependencies
- package.json
- compilerOptions
- Editor.tsx
- default.json
- compilerOptions
- Noota
- pdf.ts
- searchText.ts

## God Nodes (most connected - your core abstractions)
1. `DbState` - 21 edges
2. `compilerOptions` - 16 edges
3. `App()` - 14 edges
4. `displayTitle()` - 13 edges
5. `get_page()` - 12 edges
6. `exportBlocksToPdf()` - 11 edges
7. `Page` - 10 edges
8. `save_page()` - 10 edges
9. `upsert_page()` - 10 edges
10. `move_page()` - 9 edges

## Surprising Connections (you probably didn't know these)
- `exportBlocksToPdf()` --references--> `jspdf`  [EXTRACTED]
  src/lib/pdf.ts → package.json
- `list_all_pages()` --calls--> `list_pages()`  [INFERRED]
  src-tauri/src/lib.rs → src-tauri/src/db.rs
- `list_trash()` --calls--> `list_trashed_pages()`  [INFERRED]
  src-tauri/src/lib.rs → src-tauri/src/db.rs
- `clear_page_cover()` --calls--> `get_page()`  [INFERRED]
  src-tauri/src/lib.rs → src-tauri/src/db.rs
- `open_page()` --calls--> `get_page()`  [INFERRED]
  src-tauri/src/lib.rs → src-tauri/src/db.rs

## Import Cycles
- None detected.

## Communities (17 total, 0 thin omitted)

### Community 0 - "App.tsx"
Cohesion: 0.06
Nodes (61): App(), MenuPanel, Status, Tab, ExportDialog(), ExportFormat, ExportOptions, PaperFormat (+53 more)

### Community 1 - "db.rs"
Cohesion: 0.21
Nodes (35): Connection, Path, Row, Self, create_page(), delete_page(), empty_trash(), existing_columns() (+27 more)

### Community 2 - "tauri.conf.json"
Cohesion: 0.07
Nodes (26): **, icons/128x128@2x.png, icons/128x128.png, icons/32x32.png, icons/icon.icns, icons/icon.ico, app, security (+18 more)

### Community 3 - "lib.rs"
Cohesion: 0.22
Nodes (31): Mutex, Page, PageSummary, PathBuf, SearchHit, data_dir_display(), DbState, clear_page_cover() (+23 more)

### Community 4 - "dependencies"
Cohesion: 0.06
Nodes (33): @blocknote/code-block, @blocknote/core, @blocknote/mantine, @blocknote/react, @fontsource/inter, html2canvas, jspdf, @mantine/core (+25 more)

### Community 5 - "package.json"
Cohesion: 0.09
Nodes (22): devDependencies, @tauri-apps/cli, @types/react, @types/react-dom, typescript, vite, @vitejs/plugin-react, name (+14 more)

### Community 6 - "compilerOptions"
Cohesion: 0.09
Nodes (21): DOM, ES2020, src, compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib (+13 more)

### Community 7 - "Editor.tsx"
Cohesion: 0.15
Nodes (13): callout, CalloutTone, TONES, Editor(), insertPageLink(), isBlockDrag(), isImageFile(), parseBlocks() (+5 more)

### Community 8 - "default.json"
Cohesion: 0.18
Nodes (10): core:default, dialog:default, fs:default, main, opener:default, description, identifier, permissions (+2 more)

### Community 9 - "compilerOptions"
Cohesion: 0.22
Nodes (8): vite.config.ts, compilerOptions, allowSyntheticDefaultImports, composite, module, moduleResolution, skipLibCheck, include

### Community 10 - "Noota"
Cohesion: 0.29
Nodes (6): Data, Jalankan, Menyusul, Model, Noota, Sudah ada

### Community 15 - "pdf.ts"
Cohesion: 0.18
Nodes (18): CALLOUT_EMOJI, cellText(), coverToJpeg(), exportBlocksToPdf(), fitBox(), flattenRuns(), imageToJpeg(), importPdfIntoEditor() (+10 more)

### Community 16 - "searchText.ts"
Cohesion: 0.60
Nodes (4): cellText(), contentToPlainText(), inlineText(), walk()

## Knowledge Gaps
- **109 isolated node(s):** `name`, `private`, `version`, `type`, `dev` (+104 more)
  These have ≤1 connection - possible missing edges or undocumented components.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `dependencies` connect `dependencies` to `package.json`?**
  _High betweenness centrality (0.136) - this node is a cross-community bridge._
- **Why does `exportBlocksToPdf()` connect `pdf.ts` to `App.tsx`, `dependencies`?**
  _High betweenness centrality (0.127) - this node is a cross-community bridge._
- **Why does `jspdf` connect `dependencies` to `pdf.ts`?**
  _High betweenness centrality (0.119) - this node is a cross-community bridge._
- **What connects `name`, `private`, `version` to the rest of the system?**
  _109 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.055944055944055944 - nodes in this community are weakly interconnected._
- **Should `tauri.conf.json` be split into smaller, more focused modules?**
  _Cohesion score 0.07407407407407407 - nodes in this community are weakly interconnected._
- **Should `dependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.06060606060606061 - nodes in this community are weakly interconnected._