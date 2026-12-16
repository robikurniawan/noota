import { useState } from "react";
import { useBlockNoteEditor } from "@blocknote/react";
import type { Block } from "@blocknote/core";
import {
  announceAi,
  continueWriting,
  runTextAction,
  summarizePage,
  TEXT_ACTIONS,
  useAiSettings,
  type TextAction,
} from "../lib/ai";

function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function blockText(block: Block): string {
  const content = (block as { content?: unknown }).content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((n) =>
      n && typeof n === "object" && "text" in n
        ? String((n as { text?: string }).text || "")
        : "",
    )
    .join("");
}

function flattenDoc(blocks: Block[], out: string[] = []): string[] {
  for (const b of blocks) {
    const t = blockText(b).trim();
    if (t) out.push(t);
    if (b.children?.length) flattenDoc(b.children as Block[], out);
  }
  return out;
}

export function pageText(editor: { document: Block[] }): string {
  return flattenDoc(editor.document).join("\n");
}

function linesToBlocks(text: string, bullets: boolean) {
  return text
    .split(/\n+/)
    .map((l) => l.replace(/^\s*[-*•]\s+/, "").trim())
    .filter(Boolean)
    .map((line) => ({
      type: bullets ? "bulletListItem" : "paragraph",
      content: line,
    })) as unknown as Block[];
}

/** Toolbar dropdown: rewrite / summarize / translate the selected text. */
export function AiTextButton() {
  const editor = useBlockNoteEditor();
  const settings = useAiSettings();
  const [busy, setBusy] = useState(false);

  if (!settings.enabled) return null;

  async function run(action: TextAction) {
    const selected = editor.getSelectedText().trim();
    if (!selected) {
      announceAi({ kind: "error", text: "Pilih teks dulu." });
      return;
    }
    setBusy(true);
    announceAi({ kind: "saving", text: "AI bekerja…" });
    try {
      const result = await runTextAction(action, selected);
      if (action === "summarize") {
        const ref = editor.getTextCursorPosition().block;
        editor.insertBlocks(linesToBlocks(result, true), ref, "after");
      } else {
        editor.insertInlineContent(result.replace(/\s*\n+\s*/g, " "));
      }
      announceAi({ kind: "saved", text: "Selesai oleh AI" });
    } catch (err) {
      announceAi({ kind: "error", text: errText(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <select
      className="bn-ai-select"
      title="AI"
      value=""
      disabled={busy}
      onChange={(e) => {
        const v = e.target.value as TextAction;
        e.currentTarget.value = "";
        if (v) void run(v);
      }}
    >
      <option value="">{busy ? "AI…" : "✨ AI"}</option>
      {TEXT_ACTIONS.map((a) => (
        <option key={a.id} value={a.id}>
          {a.label}
        </option>
      ))}
    </select>
  );
}

type EditorLike = {
  document: Block[];
  getTextCursorPosition: () => { block: Block };
  insertBlocks: (blocks: Block[], ref: Block, placement: "before" | "after") => unknown;
};

/** Slash-menu items; only built when AI is enabled. */
export function buildAiSlashItems(editor: EditorLike, getTitle: () => string) {
  async function summarizeHere() {
    const text = pageText(editor);
    if (!text) {
      announceAi({ kind: "error", text: "Halaman masih kosong." });
      return;
    }
    announceAi({ kind: "saving", text: "AI meringkas…" });
    try {
      const result = await summarizePage(getTitle(), text);
      const ref = editor.document[0];
      editor.insertBlocks(
        [
          {
            type: "callout",
            props: { tone: "info" },
            content: "Ringkasan (AI)",
          } as unknown as Block,
          ...linesToBlocks(result, true),
        ],
        ref,
        "before",
      );
      announceAi({ kind: "saved", text: "Ringkasan ditambahkan" });
    } catch (err) {
      announceAi({ kind: "error", text: errText(err) });
    }
  }

  async function continueHere() {
    const text = pageText(editor);
    if (!text) {
      announceAi({ kind: "error", text: "Tulis sedikit dulu agar AI punya konteks." });
      return;
    }
    announceAi({ kind: "saving", text: "AI menulis…" });
    try {
      const result = await continueWriting(getTitle(), text);
      const last = editor.document[editor.document.length - 1];
      editor.insertBlocks(linesToBlocks(result, false), last, "after");
      announceAi({ kind: "saved", text: "Tulisan dilanjutkan" });
    } catch (err) {
      announceAi({ kind: "error", text: errText(err) });
    }
  }

  return [
    {
      title: "AI · Ringkas halaman",
      subtext: "Poin ringkasan di atas halaman",
      group: "AI",
      aliases: ["ai", "ringkas", "summary", "summarize"],
      onItemClick: () => void summarizeHere(),
    },
    {
      title: "AI · Lanjutkan menulis",
      subtext: "Tambah paragraf di akhir halaman",
      group: "AI",
      aliases: ["ai", "lanjut", "continue", "write"],
      onItemClick: () => void continueHere(),
    },
  ];
}
