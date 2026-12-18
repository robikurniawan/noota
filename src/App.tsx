import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { readFile } from "@tauri-apps/plugin-fs";
import type { Block, BlockNoteEditor } from "@blocknote/core";
import { Editor } from "./components/Editor";
import { PageIconPicker } from "./components/PageIconPicker";
import { PAGE_OPEN_EVENT } from "./components/pageLink";
import { Sidebar } from "./components/Sidebar";
import { SpotlightSearch } from "./components/SpotlightSearch";
import { ThemeSync } from "./components/ThemeSync";
import { AiSettingsPanel } from "./components/AiSettingsPanel";
import { onAiStatus } from "./lib/ai";
import { TrashPanel } from "./components/TrashPanel";
import { FileManager } from "./components/FileManager";
import {
  FILES_PICK_EVENT,
  fileUrl,
  isImageFile,
  type FileEntry,
  type FilePickRequest,
} from "./lib/files";
import { stringifyBlocksForStorage } from "./lib/mediaUrl";
import { loadUiTheme, saveUiTheme, type UiTheme } from "./lib/theme";
import {
  clearPageCover,
  createNewPage,
  getDataDir,
  listAllPages,
  openHomePage,
  openPage,
  readTextFile,
  removePage,
  setPageCover,
  upsertPage,
  writeTextFile,
  type Page,
  type PageSummary,
} from "./lib/api";
import { PageDirectoryProvider } from "./lib/pageDirectory";
import {
  ExportDialog,
  type ExportOptions,
} from "./components/ExportDialog";
import { PageBreakGuides } from "./components/PageBreakGuides";
import { exportBlocksToPdf, importPdfIntoEditor } from "./lib/pdf";
import {
  loadPdfPrintSettings,
  savePdfPrintSettings,
  type PdfPrintSettings,
} from "./lib/pdfSettings";
import { PDF_COVER_STYLES, type PdfCoverStyle } from "./lib/pdfCovers";
import {
  appendPageLinkBlock,
  displayTitle,
  extractLinkedPageIds,
} from "./lib/pages";
import { loadRecentPageIds, rememberRecentPage } from "./lib/recent";
import {
  loadSidebarMode,
  saveSidebarMode,
  type SidebarMode,
} from "./lib/sidebarLayout";
import "./App.css";

type Status = { kind: "idle" | "saving" | "saved" | "error"; text: string };
type Tab = { id: string; title: string; icon: string };
type MenuPanel = "main" | "appearance" | "pdf" | "ai" | null;

const SIDEBAR_KEY = "noota.sidebarWidth";

export default function App() {
  const [page, setPage] = useState<Page | null>(null);
  const [peekPage, setPeekPage] = useState<Page | null>(null);
  const [pages, setPages] = useState<PageSummary[]>([]);
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [dataDir, setDataDir] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle", text: "Ready" });
  const [aiChip, setAiChip] = useState<{
    kind: "saving" | "saved" | "error";
    text: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [menuPanel, setMenuPanel] = useState<MenuPanel>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [pdfScale, setPdfScale] = useState(() => {
    const raw = localStorage.getItem("noota.pdfScale");
    const n = raw === null ? 100 : Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.min(200, Math.max(10, n)) : 100;
  });
  const [recentIds, setRecentIds] = useState<string[]>(() =>
    loadRecentPageIds(),
  );
  const [sidebarMode, setSidebarMode] = useState<SidebarMode>(() =>
    loadSidebarMode(),
  );
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const raw = localStorage.getItem(SIDEBAR_KEY);
    const n = raw ? Number(raw) : 260;
    return Number.isFinite(n) ? Math.min(420, Math.max(200, n)) : 260;
  });
  const [uiTheme, setUiTheme] = useState<UiTheme>(() => loadUiTheme());
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const [filePick, setFilePick] = useState<FilePickRequest | null>(null);
  const [pdfPrint, setPdfPrint] = useState<PdfPrintSettings>(() =>
    loadPdfPrintSettings(),
  );
  const saveTimer = useRef<number | null>(null);
  const peekSaveTimer = useRef<number | null>(null);
  const editorRef = useRef<BlockNoteEditor | null>(null);
  const peekEditorRef = useRef<BlockNoteEditor | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const resizing = useRef(false);
  const coverDragging = useRef(false);
  const coverPersistTimer = useRef<number | null>(null);
  const pageCanvasRef = useRef<HTMLDivElement>(null);

  const breadcrumbs = useMemo(() => {
    if (!page) return [];
    const byId = new Map(pages.map((p) => [p.id, p]));
    const trail: PageSummary[] = [];
    let cursor: PageSummary | undefined = {
      id: page.id,
      parent_id: page.parent_id,
      title: page.title,
      icon: page.icon,
      created_at: page.created_at,
      updated_at: page.updated_at,
      child_count: 0,
      deleted_at: page.deleted_at ?? null,
    };
    const guard = new Set<string>();
    while (cursor && !guard.has(cursor.id)) {
      guard.add(cursor.id);
      trail.unshift(cursor);
      cursor = cursor.parent_id ? byId.get(cursor.parent_id) : undefined;
    }
    return trail;
  }, [page, pages]);

  const refreshPages = useCallback(async () => {
    setPages(await listAllPages());
  }, []);

  const upsertTab = useCallback((p: Page) => {
    setTabs((prev) => {
      if (prev.some((t) => t.id === p.id)) {
        return prev.map((t) =>
          t.id === p.id
            ? { id: p.id, title: p.title, icon: p.icon }
            : t,
        );
      }
      return [...prev, { id: p.id, title: p.title, icon: p.icon }];
    });
  }, []);

  const loadIntoMain = useCallback(
    async (loader: () => Promise<Page>) => {
      setLoading(true);
      setBootError(null);
      setMenuPanel(null);
      setPeekPage(null);
      editorRef.current = null;
      try {
        const next = await loader();
        setPage(next);
        upsertTab(next);
        await refreshPages();
        setStatus({ kind: "idle", text: "Ready" });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setBootError(message);
        setStatus({ kind: "error", text: message });
      } finally {
        setLoading(false);
      }
    },
    [refreshPages, upsertTab],
  );

  const openAsPeek = useCallback(
    async (id: string) => {
      try {
        const next = await openPage(id);
        setPeekPage(next);
        setMenuPanel(null);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setStatus({ kind: "error", text: message });
      }
    },
    [],
  );

  useEffect(() => {
    saveUiTheme(uiTheme);
  }, [uiTheme]);

  useEffect(() => {
    void (async () => {
      try {
        setDataDir(await getDataDir());
      } catch {
        // ignore
      }
      await loadIntoMain(() => openHomePage());
    })();
  }, [loadIntoMain]);

  useEffect(() => {
    const onPick = (e: Event) => {
      setFilePick((e as CustomEvent<FilePickRequest>).detail);
      setFilesOpen(true);
    };
    window.addEventListener(FILES_PICK_EVENT, onPick);
    return () => window.removeEventListener(FILES_PICK_EVENT, onPick);
  }, []);

  useEffect(() => {
    let timer = 0;
    const off = onAiStatus((s) => {
      window.clearTimeout(timer);
      setAiChip(s);
      setStatus({
        kind: s.kind === "saving" ? "saving" : s.kind,
        text: s.text,
      });
      if (s.kind !== "saving") {
        timer = window.setTimeout(
          () => {
            setAiChip(null);
            setStatus({ kind: "idle", text: "Ready" });
          },
          s.kind === "error" ? 6000 : 2200,
        );
      }
    });
    return () => {
      window.clearTimeout(timer);
      off();
    };
  }, []);

  useEffect(() => {
    const onOpen = (event: Event) => {
      const pageId = (event as CustomEvent<{ pageId: string }>).detail?.pageId;
      if (pageId) void openAsPeek(pageId);
    };
    window.addEventListener(PAGE_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(PAGE_OPEN_EVENT, onOpen);
  }, [openAsPeek]);

  useEffect(() => {
    if (!menuPanel) return;
    const close = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target)) return;
      if ((e.target as Element).closest?.(".more")) return;
      setMenuPanel(null);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuPanel]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!resizing.current) return;
      const next = Math.min(420, Math.max(200, e.clientX));
      setSidebarWidth(next);
    };
    const onUp = () => {
      if (!resizing.current) return;
      resizing.current = false;
      document.body.classList.remove("resizing-sidebar");
      localStorage.setItem(SIDEBAR_KEY, String(sidebarWidth));
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [sidebarWidth]);

  const persist = useCallback(
    async (
      next: Partial<{
        title: string;
        icon: string;
        cover: string;
        cover_position_y: number;
        full_width: boolean;
        font_style: string;
        content_json: string;
      }>,
      announce = "Saved",
    ) => {
      if (!page) return;
      const title = next.title ?? page.title;
      const icon = next.icon ?? page.icon;
      const cover = next.cover ?? page.cover;
      const cover_position_y =
        next.cover_position_y ?? page.cover_position_y ?? 50;
      const font_style = next.font_style ?? page.font_style;
      const content_json = next.content_json ?? page.content_json;
      const links = extractLinkedPageIds(content_json);
      const saved = await upsertPage({
        id: page.id,
        title,
        icon,
        cover,
        coverPositionY: cover_position_y,
        fullWidth: true,
        fontStyle: font_style,
        contentJson: content_json,
        linkedPageIds: links,
      });
      setPage(saved);
      upsertTab(saved);
      await refreshPages();
      setStatus({ kind: "saved", text: announce });
    },
    [page, refreshPages, upsertTab],
  );

  const insertFileIntoPage = useCallback(
    async (pageId: string, file: FileEntry) => {
      const image = isImageFile(file);
      const live =
        page?.id === pageId
          ? editorRef.current
          : peekPage?.id === pageId
            ? peekEditorRef.current
            : null;
      if (live) {
        const block = {
          type: image ? "image" : "file",
          props: {
            url: fileUrl(file),
            name: file.name,
            caption: file.caption,
            ...(image ? { showPreview: true, previewWidth: 560 } : {}),
          },
        };
        const doc = live.document as Block[];
        live.insertBlocks([block] as never, doc[doc.length - 1], "after");
        return;
      }
      const target = await openPage(pageId);
      let blocks: unknown[] = [];
      try {
        const parsed = JSON.parse(target.content_json);
        if (Array.isArray(parsed)) blocks = parsed;
      } catch {
        // start fresh
      }
      // Persist absolute path — convertFileSrc is rebuilt when the page opens.
      const block = {
        type: image ? "image" : "file",
        props: {
          url: file.path,
          name: file.name,
          caption: file.caption,
          ...(image ? { showPreview: true, previewWidth: 560 } : {}),
        },
      };
      const content_json = stringifyBlocksForStorage([...blocks, block]);
      await upsertPage({
        id: target.id,
        title: target.title,
        icon: target.icon,
        cover: target.cover,
        coverPositionY: target.cover_position_y ?? 50,
        fullWidth: true,
        fontStyle: target.font_style,
        contentJson: content_json,
        linkedPageIds: extractLinkedPageIds(content_json),
      });
      await refreshPages();
    },
    [page?.id, peekPage?.id, refreshPages],
  );

  const scheduleContentSave = useCallback(
    (blocks: Block[], editor: BlockNoteEditor) => {
      editorRef.current = editor;
      if (!page) return;
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      setStatus({ kind: "saving", text: "Saving…" });
      const content_json = stringifyBlocksForStorage(blocks);
      saveTimer.current = window.setTimeout(() => {
        void persist({ content_json }).catch((err) => {
          const message = err instanceof Error ? err.message : String(err);
          setStatus({ kind: "error", text: message });
        });
      }, 400);
    },
    [page, persist],
  );

  const persistPeek = useCallback(
    async (content_json: string) => {
      if (!peekPage) return;
      const links = extractLinkedPageIds(content_json);
      const saved = await upsertPage({
        id: peekPage.id,
        title: peekPage.title,
        icon: peekPage.icon,
        cover: peekPage.cover,
        coverPositionY: peekPage.cover_position_y ?? 50,
        fullWidth: true,
        fontStyle: peekPage.font_style,
        contentJson: content_json,
        linkedPageIds: links,
      });
      setPeekPage(saved);
      if (page?.id === saved.id) setPage(saved);
      upsertTab(saved);
      await refreshPages();
    },
    [peekPage, page?.id, refreshPages, upsertTab],
  );

  const schedulePeekSave = useCallback(
    (blocks: Block[], editor: BlockNoteEditor) => {
      peekEditorRef.current = editor;
      if (!peekPage) return;
      if (peekSaveTimer.current) window.clearTimeout(peekSaveTimer.current);
      const content_json = stringifyBlocksForStorage(blocks);
      peekSaveTimer.current = window.setTimeout(() => {
        void persistPeek(content_json).catch(() => {
          /* peek save is silent */
        });
      }, 500);
    },
    [peekPage, persistPeek],
  );

  function updateCoverPosition(clientY: number, el: HTMLDivElement) {
    const rect = el.getBoundingClientRect();
    const y = ((clientY - rect.top) / rect.height) * 100;
    const cover_position_y = Math.min(100, Math.max(0, y));
    setPage((p) => (p ? { ...p, cover_position_y } : p));
    if (coverPersistTimer.current) window.clearTimeout(coverPersistTimer.current);
    coverPersistTimer.current = window.setTimeout(() => {
      void persist({ cover_position_y }, "Cover position saved");
    }, 350);
  }

  async function handleNewRoot() {
    const created = await createNewPage({ title: "Untitled" });
    await loadIntoMain(async () => created);
    window.setTimeout(() => titleRef.current?.focus(), 80);
  }

  async function handleNewChild(parentId: string) {
    const created = await createNewPage({ parentId, title: "Untitled" });
    try {
      const parent = await openPage(parentId);
      const content_json = appendPageLinkBlock(parent.content_json, {
        id: created.id,
        title: created.title,
        icon: created.icon,
      });
      const links = extractLinkedPageIds(content_json);
      await upsertPage({
        id: parent.id,
        title: parent.title,
        icon: parent.icon,
        cover: parent.cover,
        coverPositionY: parent.cover_position_y ?? 50,
        fullWidth: true,
        fontStyle: parent.font_style,
        contentJson: content_json,
        linkedPageIds: links,
      });
      if (page?.id === parentId) {
        setPage((p) => (p ? { ...p, content_json } : p));
      }
      await refreshPages();
    } catch {
      // ignore parent link errors; child still opens
    }
    await loadIntoMain(async () => created);
    window.setTimeout(() => titleRef.current?.focus(), 80);
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Move this page and its sub-pages to Trash?")) return;
    await removePage(id);
    setTabs((prev) => prev.filter((t) => t.id !== id));
    if (peekPage?.id === id) setPeekPage(null);
    await refreshPages();
    if (page?.id === id) {
      await loadIntoMain(() => openHomePage());
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSpotlightOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function handleExportMd() {
    const editor = editorRef.current;
    if (!page || !editor) return;
    try {
      const markdown = await editor.blocksToMarkdownLossy(editor.document);
      const path = await save({
        defaultPath: `${displayTitle(page.title)}.md`,
        filters: [{ name: "Markdown", extensions: ["md"] }],
      });
      if (!path) return;
      await writeTextFile(path, markdown);
      setStatus({ kind: "saved", text: `Exported ${path}` });
      setMenuPanel(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStatus({ kind: "error", text: message });
    }
  }

  async function handleExportHtml() {
    const editor = editorRef.current;
    if (!page || !editor) return;
    try {
      const html = await editor.blocksToHTMLLossy(editor.document);
      const path = await save({
        defaultPath: `${displayTitle(page.title)}.html`,
        filters: [{ name: "HTML", extensions: ["html"] }],
      });
      if (!path) return;
      const doc = `<!doctype html><html><head><meta charset="utf-8"><title>${displayTitle(page.title)}</title><style>body{font-family:Inter,system-ui,sans-serif;max-width:720px;margin:40px auto;color:#111;line-height:1.5}</style></head><body><h1>${displayTitle(page.title)}</h1>${html}</body></html>`;
      await writeTextFile(path, doc);
      setStatus({ kind: "saved", text: `Exported ${path}` });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStatus({ kind: "error", text: message });
    }
  }

  async function runExport(opts: ExportOptions) {
    const editor = editorRef.current;
    if (!page || !editor) return;
    setExportOpen(false);
    setMenuPanel(null);
    setPdfScale(opts.scalePercent);
    localStorage.setItem("noota.pdfScale", String(opts.scalePercent));
    if (opts.format === "markdown") {
      await handleExportMd();
      return;
    }
    if (opts.format === "html") {
      await handleExportHtml();
      return;
    }
    try {
      const path = await save({
        defaultPath: `${displayTitle(page.title)}.pdf`,
        filters: [{ name: "PDF", extensions: ["pdf"] }],
      });
      if (!path) return;
      setExportingPdf(true);
      setStatus({ kind: "saving", text: "Exporting PDF…" });
      await exportBlocksToPdf({
        filePath: path,
        title: page.title,
        icon: page.icon,
        coverSrc: page.cover ? convertFileSrc(page.cover) : "",
        coverPositionY: page.cover_position_y,
        blocks: editor.document as never,
        scalePercent: opts.scalePercent,
        paper: opts.paper,
        contentWidthPx: 1100,
        footerBorder: pdfPrint.footerBorder,
        generatedCovers: pdfPrint.generatedCovers,
      });
      setStatus({ kind: "saved", text: `Exported ${path}` });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStatus({ kind: "error", text: message });
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleImportPdf() {
    const editor = editorRef.current;
    if (!page || !editor) return;
    try {
      const path = await open({
        multiple: false,
        filters: [{ name: "PDF", extensions: ["pdf"] }],
      });
      if (!path || Array.isArray(path)) return;
      const bytes = await readFile(path);
      const file = new File([bytes], "import.pdf", {
        type: "application/pdf",
      });
      await importPdfIntoEditor(editor, file);
      await persist(
        { content_json: stringifyBlocksForStorage(editor.document as unknown[]) },
        "Imported PDF",
      );
      setMenuPanel(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStatus({ kind: "error", text: message });
    }
  }

  async function handleImportMd() {
    const editor = editorRef.current;
    if (!page || !editor) return;
    try {
      const path = await open({
        multiple: false,
        filters: [{ name: "Markdown", extensions: ["md", "markdown", "txt"] }],
      });
      if (!path || Array.isArray(path)) return;
      const markdown = await readTextFile(path);
      const blocks = await editor.tryParseMarkdownToBlocks(markdown);
      editor.replaceBlocks(editor.document, blocks);
      await persist(
        { content_json: stringifyBlocksForStorage(blocks as unknown[]) },
        "Imported Markdown",
      );
      setMenuPanel(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStatus({ kind: "error", text: message });
    }
  }

  async function handleAddCover() {
    if (!page) return;
    const path = await open({
      multiple: false,
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif"] }],
    });
    if (!path || Array.isArray(path)) return;
    const saved = await setPageCover(page.id, path);
    setPage(saved);
    setStatus({ kind: "saved", text: "Cover updated" });
    setMenuPanel(null);
  }

  async function handleClearCover() {
    if (!page) return;
    const saved = await clearPageCover(page.id);
    setPage(saved);
    setStatus({ kind: "saved", text: "Cover removed" });
    setMenuPanel(null);
  }

  function setSidebarModePersist(mode: SidebarMode) {
    setSidebarMode(mode);
    saveSidebarMode(mode);
  }

  function closeTab(id: string) {
    setRecentIds(rememberRecentPage(id));
    setTabs((prev) => {
      const next = prev.filter((t) => t.id !== id);
      if (page?.id === id) {
        const fallback = next[next.length - 1];
        if (fallback) void loadIntoMain(() => openPage(fallback.id));
        else void loadIntoMain(() => openHomePage());
      }
      return next;
    });
  }

  const coverSrc = page?.cover ? convertFileSrc(page.cover) : "";
  const coverY = page?.cover_position_y ?? 50;
  const innerClass = [
    "content-inner",
    "full",
    `font-${page?.font_style || "default"}`,
  ].join(" ");

  if (bootError && !page) {
    return (
      <div className="boot-error">
        <h1>Noota</h1>
        <p>Could not open local database.</p>
        <pre>{bootError}</pre>
        <p>
          Run with <code>npm run tauri dev</code>
        </p>
      </div>
    );
  }

  return (
    <PageDirectoryProvider pages={pages}>
    <div className={`app-shell sidebar-mode-${sidebarMode}`}>
      <SpotlightSearch
        open={spotlightOpen}
        onClose={() => setSpotlightOpen(false)}
        onOpenPage={(id) => void loadIntoMain(() => openPage(id))}
        onOpenTrash={() => setTrashOpen(true)}
      />
      <FileManager
        open={filesOpen}
        pages={pages}
        activePageId={page?.id ?? null}
        onInsertToPage={insertFileIntoPage}
        pickMode={!!filePick}
        onPick={(file) => {
          filePick?.onPick(file);
          setFilePick(null);
          setFilesOpen(false);
        }}
        onClose={() => {
          setFilePick(null);
          setFilesOpen(false);
        }}
      />
      <TrashPanel
        open={trashOpen}
        onClose={() => setTrashOpen(false)}
        onRestored={() => void refreshPages()}
      />
      {exportOpen ? (
        <ExportDialog
          initialScale={pdfScale}
          onCancel={() => setExportOpen(false)}
          onExport={(opts) => void runExport(opts)}
        />
      ) : null}
      {exportingPdf ? (
        <div className="export-overlay" role="status">
          <div className="export-card">
            <div className="export-spinner" />
            <div>Exporting PDF…</div>
            <p>Preparing A4 pages</p>
          </div>
        </div>
      ) : null}
      <ThemeSync theme={uiTheme} />
      {aiChip ? (
        <div className={`ai-chip ai-chip-${aiChip.kind}`} role="status">
          {aiChip.kind === "saving" ? (
            <span className="ai-spinner" aria-hidden />
          ) : aiChip.kind === "saved" ? (
            <span aria-hidden>✓</span>
          ) : (
            <span aria-hidden>!</span>
          )}
          <span>{aiChip.text}</span>
        </div>
      ) : null}
      {sidebarMode !== "closed" ? (
        <Sidebar
          pages={pages}
          recentIds={recentIds}
          activeId={page?.id ?? null}
          width={sidebarWidth}
          onOpen={(id) => void loadIntoMain(() => openPage(id))}
          onNewRoot={() => void handleNewRoot()}
          onNewChild={(id) => void handleNewChild(id)}
          onDelete={(id) => void handleDelete(id)}
          onCollapse={() => setSidebarModePersist("closed")}
          onOpenSearch={() => setSpotlightOpen(true)}
          onOpenTrash={() => setTrashOpen(true)}
          onOpenFiles={() => {
            setFilePick(null);
            setFilesOpen(true);
          }}
        />
      ) : null}
      {sidebarMode === "open" ? (
        <div
          className="sidebar-resizer"
          onMouseDown={() => {
            resizing.current = true;
            document.body.classList.add("resizing-sidebar");
          }}
          title="Drag to resize"
        />
      ) : null}

      <main className="workspace">
        <div className="window-chrome">
        <div className="tabbar">
          {sidebarMode === "closed" ? (
            <div className="tabbar-side">
              <button
                type="button"
                className="chrome-btn"
                title="Show sidebar"
                onClick={() => setSidebarModePersist("open")}
              >
                ☰
              </button>
            </div>
          ) : null}
          <div className="tabs">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`tab ${page?.id === tab.id ? "active" : ""}`}
                onClick={() => void loadIntoMain(() => openPage(tab.id))}
              >
                <span className="tab-icon">{tab.icon}</span>
                <span className="tab-title">{displayTitle(tab.title)}</span>
                <span
                  className="tab-close"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.id);
                  }}
                >
                  ×
                </span>
              </button>
            ))}
            <button
              type="button"
              className="tab-add"
              onClick={() => void handleNewRoot()}
              title="New tab"
            >
              +
            </button>
          </div>
        </div>

        <header className="page-toolbar">
          <div className="page-toolbar-left crumbs">
            {breadcrumbs.map((crumb, i) => (
              <span key={crumb.id} className="crumb">
                {i > 0 && <span className="sep">/</span>}
                <button
                  type="button"
                  onClick={() =>
                    void loadIntoMain(() => openPage(crumb.id))
                  }
                >
                  <span className="crumb-icon">{crumb.icon}</span>
                  <span>{displayTitle(crumb.title)}</span>
                </button>
              </span>
            ))}
          </div>

          <div className="page-toolbar-right top-actions">
            <span className={`pill status-${status.kind}`}>
              {status.kind === "saving"
                ? "Saving"
                : status.kind === "saved"
                  ? "Saved"
                  : status.kind === "error"
                    ? "Error"
                    : "Ready"}
            </span>
            <button
              type="button"
              className="ghost more"
              onClick={() =>
                setMenuPanel((v) => (v ? null : "main"))
              }
              aria-label="More"
            >
              ⋯
            </button>
          </div>

          {menuPanel && page && (
            <div className="page-menu" ref={menuRef}>
              {menuPanel === "main" && (
                <>
                  <div className="menu-title">Page</div>
                  <button
                    type="button"
                    onClick={() => void handleNewChild(page.id)}
                  >
                    Add sub-page
                  </button>
                  <button type="button" onClick={() => void handleAddCover()}>
                    {page.cover ? "Change cover" : "Add cover"}
                  </button>
                  {page.cover ? (
                    <button type="button" onClick={() => void handleClearCover()}>
                      Remove cover
                    </button>
                  ) : null}

                  <div className="menu-sep" />
                  <div className="menu-title">Import &amp; export</div>
                  <button type="button" onClick={() => void handleImportMd()}>
                    Import from Markdown
                  </button>
                  <button type="button" onClick={() => void handleImportPdf()}>
                    Import from PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuPanel(null);
                      setExportOpen(true);
                    }}
                  >
                    Export…
                  </button>

                  <div className="menu-sep" />
                  <div className="menu-title">Settings</div>
                  <button
                    type="button"
                    className="has-sub"
                    onClick={() => setMenuPanel("appearance")}
                  >
                    Appearance
                    <span>›</span>
                  </button>
                  <button
                    type="button"
                    className="has-sub"
                    onClick={() => setMenuPanel("pdf")}
                  >
                    PDF &amp; print
                    <span>›</span>
                  </button>
                  <button
                    type="button"
                    className="has-sub"
                    onClick={() => setMenuPanel("ai")}
                  >
                    AI assistant
                    <span>›</span>
                  </button>

                  <div className="menu-sep" />
                  <button
                    type="button"
                    className="danger"
                    onClick={() => void handleDelete(page.id)}
                  >
                    Delete page
                  </button>
                  <div className="menu-meta">
                    Last edited {new Date(page.updated_at).toLocaleString()}
                    {dataDir ? ` · ${dataDir}` : ""}
                  </div>
                </>
              )}
              {menuPanel === "ai" && (
                <AiSettingsPanel onBack={() => setMenuPanel("main")} />
              )}
              {menuPanel === "appearance" && (
                <>
                  <button
                    type="button"
                    className="back"
                    onClick={() => setMenuPanel("main")}
                  >
                    ‹ Appearance
                  </button>
                  <div className="menu-title">Theme</div>
                  <div className="theme-buttons">
                    {(
                      [
                        ["dark", "Dark"],
                        ["light", "Light"],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        className={uiTheme === value ? "active" : ""}
                        onClick={() => setUiTheme(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="menu-title">Font style</div>
                  <div className="font-picker">
                    {(
                      [
                        ["default", "Default", "Ag"],
                        ["serif", "Serif", "Ag"],
                        ["mono", "Mono", "Ag"],
                      ] as const
                    ).map(([value, label, sample]) => (
                      <button
                        key={value}
                        type="button"
                        className={`font-card font-${value} ${
                          page.font_style === value ? "active" : ""
                        }`}
                        onClick={() =>
                          void persist({ font_style: value }, "Font updated")
                        }
                      >
                        <span className="sample">{sample}</span>
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
              {menuPanel === "pdf" && (
                <>
                  <button
                    type="button"
                    className="back"
                    onClick={() => setMenuPanel("main")}
                  >
                    ‹ PDF & print
                  </button>
                  <div className="menu-title">Page markers</div>
                  <label className="toggle-row">
                    <span>Soft page dividers (editor only)</span>
                    <input
                      type="checkbox"
                      checked={pdfPrint.pageDividers}
                      onChange={(e) => {
                        const next = {
                          ...pdfPrint,
                          pageDividers: e.target.checked,
                        };
                        setPdfPrint(next);
                        savePdfPrintSettings(next);
                      }}
                    />
                  </label>
                  <label className="toggle-row pdf-scale-row">
                    <span>Export scale {Math.round(pdfScale)}%</span>
                    <input
                      type="range"
                      min={10}
                      max={200}
                      step={5}
                      value={pdfScale}
                      onChange={(e) => {
                        const next = Math.min(
                          200,
                          Math.max(10, Number(e.target.value) || 100),
                        );
                        setPdfScale(next);
                        localStorage.setItem("noota.pdfScale", String(next));
                      }}
                    />
                  </label>
                  <div className="menu-title">Generated covers</div>
                  <label className="toggle-row">
                    <span>Front & back covers</span>
                    <input
                      type="checkbox"
                      checked={pdfPrint.generatedCovers.enabled}
                      onChange={(e) => {
                        const next = {
                          ...pdfPrint,
                          generatedCovers: {
                            ...pdfPrint.generatedCovers,
                            enabled: e.target.checked,
                          },
                        };
                        setPdfPrint(next);
                        savePdfPrintSettings(next);
                      }}
                    />
                  </label>
                  <label className="toggle-row pdf-cover-style-row">
                    <span>Cover style</span>
                    <select
                      value={pdfPrint.generatedCovers.style}
                      disabled={!pdfPrint.generatedCovers.enabled}
                      onChange={(e) => {
                        const next = {
                          ...pdfPrint,
                          generatedCovers: {
                            ...pdfPrint.generatedCovers,
                            style: e.target.value as PdfCoverStyle,
                          },
                        };
                        setPdfPrint(next);
                        savePdfPrintSettings(next);
                      }}
                    >
                      {PDF_COVER_STYLES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="pdf-cover-swatches">
                    <span>Cover colors follow footer</span>
                    <i
                      style={{ background: pdfPrint.footerBorder.color1 }}
                      title={pdfPrint.footerBorder.color1}
                    />
                    <i
                      style={{ background: pdfPrint.footerBorder.color2 }}
                      title={pdfPrint.footerBorder.color2}
                    />
                  </div>
                  <div className="menu-title">Footer border</div>
                  <label className="toggle-row">
                    <span>Dual-color border</span>
                    <input
                      type="checkbox"
                      checked={pdfPrint.footerBorder.enabled}
                      onChange={(e) => {
                        const next = {
                          ...pdfPrint,
                          footerBorder: {
                            ...pdfPrint.footerBorder,
                            enabled: e.target.checked,
                          },
                        };
                        setPdfPrint(next);
                        savePdfPrintSettings(next);
                      }}
                    />
                  </label>
                  <div className="pdf-border-fields">
                    <label>
                      Color 1
                      <input
                        type="color"
                        value={pdfPrint.footerBorder.color1}
                        onChange={(e) => {
                          const next = {
                            ...pdfPrint,
                            footerBorder: {
                              ...pdfPrint.footerBorder,
                              color1: e.target.value,
                            },
                          };
                          setPdfPrint(next);
                          savePdfPrintSettings(next);
                        }}
                      />
                    </label>
                    <label>
                      Color 2
                      <input
                        type="color"
                        value={pdfPrint.footerBorder.color2}
                        onChange={(e) => {
                          const next = {
                            ...pdfPrint,
                            footerBorder: {
                              ...pdfPrint.footerBorder,
                              color2: e.target.value,
                            },
                          };
                          setPdfPrint(next);
                          savePdfPrintSettings(next);
                        }}
                      />
                    </label>
                    <label>
                      Thick 1
                      <input
                        type="number"
                        min={0.4}
                        max={6}
                        step={0.1}
                        value={pdfPrint.footerBorder.thickness1}
                        onChange={(e) => {
                          const next = {
                            ...pdfPrint,
                            footerBorder: {
                              ...pdfPrint.footerBorder,
                              thickness1: Number(e.target.value) || 1.5,
                            },
                          };
                          setPdfPrint(next);
                          savePdfPrintSettings(next);
                        }}
                      />
                    </label>
                    <label>
                      Thick 2
                      <input
                        type="number"
                        min={0.3}
                        max={6}
                        step={0.1}
                        value={pdfPrint.footerBorder.thickness2}
                        onChange={(e) => {
                          const next = {
                            ...pdfPrint,
                            footerBorder: {
                              ...pdfPrint.footerBorder,
                              thickness2: Number(e.target.value) || 0.8,
                            },
                          };
                          setPdfPrint(next);
                          savePdfPrintSettings(next);
                        }}
                      />
                    </label>
                  </div>
                </>
              )}
            </div>
          )}
        </header>
        </div>

        <div className="page-canvas" ref={pageCanvasRef}>
          <PageBreakGuides
            enabled={pdfPrint.pageDividers}
            canvasRef={pageCanvasRef}
            scalePercent={pdfScale}
            paper="a4"
            fullWidth
            pageKey={page?.id || ""}
          />
          {page && !loading ? (
            <>
              {page.cover ? (
                <div
                  className="cover cover-draggable"
                  onPointerDown={(e) => {
                    if ((e.target as Element).closest(".cover-actions")) return;
                    coverDragging.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    if (!coverDragging.current) return;
                    updateCoverPosition(e.clientY, e.currentTarget);
                  }}
                  onPointerUp={(e) => {
                    coverDragging.current = false;
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }}
                  onPointerCancel={() => {
                    coverDragging.current = false;
                  }}
                >
                  <img
                    src={coverSrc}
                    alt=""
                    style={{ objectPosition: `center ${coverY}%` }}
                    draggable={false}
                  />
                  <div className="cover-actions">
                    <button type="button" onClick={() => void handleAddCover()}>
                      Change cover
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleClearCover()}
                    >
                      Remove
                    </button>
                  </div>
                  <span className="cover-drag-hint">Drag to reposition</span>
                </div>
              ) : null}

              <div className={innerClass}>
                <div className="page-header">
                  <div className="title-icon-cluster">
                    <PageIconPicker
                      icon={page.icon}
                      onChange={(icon) => void persist({ icon }, "Icon updated")}
                    />
                    <div className="icon-hover-actions">
                      {!page.cover ? (
                        <button
                          type="button"
                          onClick={() => void handleAddCover()}
                        >
                          Add cover
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <input
                    ref={titleRef}
                    className="page-title-input"
                    value={page.title}
                    placeholder="New page"
                    onChange={(e) => {
                      const title = e.target.value;
                      setPage({ ...page, title });
                      upsertTab({ ...page, title });
                      if (saveTimer.current)
                        window.clearTimeout(saveTimer.current);
                      setStatus({ kind: "saving", text: "Saving…" });
                      saveTimer.current = window.setTimeout(() => {
                        void persist({ title }, "Saved");
                      }, 350);
                    }}
                  />
                </div>
                <div className="editor-wrap">
                  <Editor
                    key={page.id}
                    pageId={page.id}
                    initialContent={page.content_json}
                    pages={pages}
                    uiTheme={uiTheme}
                    fontStyle={page.font_style || "default"}
                    onChange={scheduleContentSave}
                    onCreatePage={async () => {
                      const created = await createNewPage({
                        parentId: page.id,
                        title: "Untitled",
                      });
                      await refreshPages();
                      return created;
                    }}
                  />
                </div>
              </div>
            </>
          ) : (
            <div className="loading">Opening page…</div>
          )}
        </div>

      </main>

      {peekPage && (
        <>
          <button
            type="button"
            className="peek-backdrop"
            aria-label="Close peek"
            onClick={() => setPeekPage(null)}
          />
          <aside className="peek-panel">
            <div className="peek-top">
              <div className="peek-title">
                <span>{peekPage.icon}</span>
                <strong>{displayTitle(peekPage.title)}</strong>
              </div>
              <div className="peek-actions">
                <button
                  type="button"
                  onClick={() => {
                    const id = peekPage.id;
                    setPeekPage(null);
                    void loadIntoMain(() => openPage(id));
                  }}
                >
                  Open full
                </button>
                <button type="button" onClick={() => setPeekPage(null)}>
                  ×
                </button>
              </div>
            </div>
            <div
              className={`peek-body content-inner compact font-${
                peekPage.font_style || "default"
              }`}
            >
              <div className="page-header peek-page-header">
                <span className="peek-page-icon">{peekPage.icon}</span>
                <h2>{displayTitle(peekPage.title)}</h2>
              </div>
              <div className="editor-wrap peek-editor">
                <Editor
                  key={`peek-${peekPage.id}`}
                  pageId={peekPage.id}
                  initialContent={peekPage.content_json}
                  pages={pages}
                  uiTheme={uiTheme}
                  fontStyle={peekPage.font_style || "default"}
                  onChange={schedulePeekSave}
                />
              </div>
            </div>
          </aside>
        </>
      )}
    </div>
    </PageDirectoryProvider>
  );
}
