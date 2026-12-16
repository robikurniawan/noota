import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addFile,
  deleteFile,
  fileUrl,
  formatSize,
  isImageFile,
  listFiles,
  updateFile,
  withExtension,
  type FileEntry,
} from "../lib/files";
import type { PageSummary } from "../lib/api";
import { displayTitle } from "../lib/pages";
import { announceAi, describeImage, loadAiSettings } from "../lib/ai";

type Props = {
  open: boolean;
  /** When set, clicking a file picks it for the note instead of editing. */
  pickMode: boolean;
  pages: PageSummary[];
  activePageId: string | null;
  onInsertToPage: (pageId: string, file: FileEntry) => Promise<void>;
  onPick: (file: FileEntry) => void;
  onClose: () => void;
};

type Filter = "all" | "images" | "docs";

function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function FileManager({
  open,
  pickMode,
  pages,
  activePageId,
  onInsertToPage,
  onPick,
  onClose,
}: Props) {
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [captionDraft, setCaptionDraft] = useState("");
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const [uploading, setUploading] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [message, setMessage] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const [targetPage, setTargetPage] = useState("");
  const [inserting, setInserting] = useState(false);

  const refresh = useCallback(async () => {
    setFiles(await listFiles());
  }, []);

  useEffect(() => {
    if (!open) return;
    setMessage("");
    void refresh().catch((e) => setMessage(errText(e)));
  }, [open, refresh]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    setTargetPage((cur) =>
      cur && pages.some((p) => p.id === cur) ? cur : activePageId || pages[0]?.id || "",
    );
  }, [open, activePageId, pages]);

  async function insertSelected() {
    if (!selected || !targetPage) return;
    setInserting(true);
    try {
      await onInsertToPage(targetPage, selected);
      const title = pages.find((p) => p.id === targetPage)?.title;
      setMessage("");
      announceAi({
        kind: "saved",
        text: `Ditambahkan ke "${displayTitle(title || "")}"`,
      });
    } catch (err) {
      setMessage(errText(err));
    } finally {
      setInserting(false);
    }
  }

  const selected = files.find((f) => f.id === selectedId) || null;

  useEffect(() => {
    setNameDraft(selected?.name || "");
    setCaptionDraft(selected?.caption || "");
  }, [selected?.id, selected?.name, selected?.caption]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return files.filter((f) => {
      if (filter === "images" && !f.mime.startsWith("image/")) return false;
      if (filter === "docs" && f.mime.startsWith("image/")) return false;
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) || f.caption.toLowerCase().includes(q)
      );
    });
  }, [files, filter, query]);

  function patch(entry: FileEntry) {
    setFiles((cur) => cur.map((f) => (f.id === entry.id ? entry : f)));
  }

  function setBusy(id: string, on: boolean) {
    setBusyIds((cur) => {
      const next = new Set(cur);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function aiLabel(entry: FileEntry, manual = false) {
    setBusy(entry.id, true);
    if (manual) announceAi({ kind: "saving", text: "AI membaca gambar…" });
    try {
      const meta = await describeImage(fileUrl(entry), entry.name);
      const name = meta.name ? withExtension(meta.name, entry.name) : entry.name;
      const updated = await updateFile(
        entry.id,
        name,
        meta.caption || entry.caption,
      );
      patch(updated);
      if (manual) announceAi({ kind: "saved", text: "Nama & caption diperbarui" });
    } catch (err) {
      announceAi({
        kind: "error",
        text: `Auto-caption gagal: ${errText(err)}`,
      });
    } finally {
      setBusy(entry.id, false);
    }
  }

  async function upload(list: FileList | File[]) {
    const items = Array.from(list);
    if (!items.length) return;
    setUploading((n) => n + items.length);
    const added: FileEntry[] = [];
    for (const file of items) {
      try {
        const entry = await addFile(file);
        added.push(entry);
        setFiles((cur) => [entry, ...cur]);
      } catch (err) {
        setMessage(`Gagal mengunggah ${file.name}: ${errText(err)}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
    const ai = loadAiSettings();
    if (ai.enabled && ai.autoImageMeta) {
      for (const entry of added) {
        if (isImageFile(entry)) await aiLabel(entry);
      }
    }
  }

  async function saveMeta() {
    if (!selected) return;
    if (
      nameDraft.trim() === selected.name &&
      captionDraft.trim() === selected.caption
    ) {
      return;
    }
    try {
      patch(await updateFile(selected.id, nameDraft, captionDraft));
    } catch (err) {
      setMessage(errText(err));
    }
  }

  async function remove(entry: FileEntry) {
    if (
      !window.confirm(
        `Hapus "${entry.name}"? Catatan yang memakai file ini akan kehilangan gambarnya.`,
      )
    ) {
      return;
    }
    try {
      await deleteFile(entry.id);
      setFiles((cur) => cur.filter((f) => f.id !== entry.id));
      if (selectedId === entry.id) setSelectedId(null);
    } catch (err) {
      setMessage(errText(err));
    }
  }

  if (!open) return null;

  const aiOn = loadAiSettings().enabled;

  return (
    <div
      className="files-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`files-panel ${dragOver ? "drag" : ""}`}
        role="dialog"
        aria-label="Files"
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragOver(false);
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          setDragOver(false);
          void upload(e.dataTransfer.files);
        }}
      >
        <div className="files-top">
          <div>
            <h3>{pickMode ? "Pilih file untuk catatan" : "Files"}</h3>
            <p className="files-sub">
              {pickMode
                ? "Klik file untuk menyisipkannya ke halaman."
                : "Unggah dulu di sini, lalu pakai di catatan lewat / → File dari Files."}
            </p>
          </div>
          <button type="button" className="layout-btn" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="files-bar">
          <div className="files-tabs">
            {(
              [
                ["all", "Semua"],
                ["images", "Gambar"],
                ["docs", "Dokumen"],
              ] as [Filter, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={filter === id ? "on" : ""}
                onClick={() => setFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            className="files-search"
            type="search"
            placeholder="Cari nama atau caption…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            type="button"
            className="files-upload"
            onClick={() => inputRef.current?.click()}
          >
            ＋ Upload
          </button>
          <input
            ref={inputRef}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) void upload(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        {message ? <p className="files-message">{message}</p> : null}

        <div className="files-main">
          <div className="files-grid-wrap">
            {visible.length === 0 && !uploading ? (
              <div className="files-empty">
                <strong>
                  {files.length ? "Tidak ada hasil" : "Belum ada file"}
                </strong>
                <span>
                  {files.length
                    ? "Coba kata kunci atau filter lain."
                    : "Seret file ke sini atau klik Upload."}
                </span>
              </div>
            ) : (
              <div className="files-grid">
                {uploading > 0 ? (
                  <div className="file-card file-card-loading">
                    <span className="ai-spinner" />
                    <small>Mengunggah {uploading}…</small>
                  </div>
                ) : null}
                {visible.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`file-card ${selectedId === f.id ? "on" : ""}`}
                    onClick={() =>
                      pickMode ? onPick(f) : setSelectedId(f.id)
                    }
                  >
                    <div className="file-thumb">
                      {isImageFile(f) ? (
                        <img src={fileUrl(f)} alt="" loading="lazy" />
                      ) : (
                        <span className="file-ext">
                          {(f.name.split(".").pop() || "file")
                            .slice(0, 4)
                            .toUpperCase()}
                        </span>
                      )}
                      {busyIds.has(f.id) ? (
                        <span className="file-busy">
                          <span className="ai-spinner" />
                          AI…
                        </span>
                      ) : null}
                    </div>
                    <div className="file-name" title={f.name}>
                      {f.name}
                    </div>
                    <div className="file-meta">
                      {formatSize(f.size)}
                      {f.caption ? ` · ${f.caption}` : ""}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {!pickMode && selected ? (
            <aside className="files-detail">
              <div className="file-preview">
                {isImageFile(selected) ? (
                  <img src={fileUrl(selected)} alt="" />
                ) : (
                  <span className="file-ext">
                    {(selected.name.split(".").pop() || "file")
                      .slice(0, 4)
                      .toUpperCase()}
                  </span>
                )}
              </div>
              <label>
                Nama
                <input
                  type="text"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onBlur={() => void saveMeta()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                />
              </label>
              <label>
                Caption
                <textarea
                  rows={3}
                  value={captionDraft}
                  onChange={(e) => setCaptionDraft(e.target.value)}
                  onBlur={() => void saveMeta()}
                />
              </label>
              <div className="file-info">
                {formatSize(selected.size)} · {selected.mime || "file"}
                <br />
                {new Date(selected.created_at).toLocaleString()}
              </div>
              <label>
                Tambahkan ke halaman
                <select
                  value={targetPage}
                  onChange={(e) => setTargetPage(e.target.value)}
                >
                  {pages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.icon} {displayTitle(p.title)}
                      {p.id === activePageId ? " (halaman ini)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <div className="file-actions">
                <button
                  type="button"
                  className="primary"
                  disabled={!targetPage || inserting}
                  onClick={() => void insertSelected()}
                >
                  {inserting ? "Menambahkan…" : "＋ Tambahkan ke halaman"}
                </button>
                {aiOn && isImageFile(selected) ? (
                  <button
                    type="button"
                    disabled={busyIds.has(selected.id)}
                    onClick={() => void aiLabel(selected, true)}
                  >
                    ✨ Nama &amp; caption AI
                  </button>
                ) : null}
                <button
                  type="button"
                  className="danger"
                  onClick={() => void remove(selected)}
                >
                  Hapus
                </button>
              </div>
            </aside>
          ) : null}
        </div>
      </div>
    </div>
  );
}
