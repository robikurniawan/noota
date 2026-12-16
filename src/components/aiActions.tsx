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

function toLines(text: string): string[] {
  return text
    .split(/\n+/)
    .map((l) => l.replace(/^\s*[-*•]\s+/, "").trim())
    .filter(Boolean);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type TypeEditor = {
  insertInlineContent: (
    content: string,
    opts?: { updateSelection?: boolean },
  ) => void;
  insertBlocks: (
    blocks: Block[],
    ref: Block,
    placement: "before" | "after",
  ) => Block[];
  setTextCursorPosition: (block: Block, placement?: "start" | "end") => void;
};

/** Types `text` at the cursor a few characters at a time. */
async function typeText(editor: TypeEditor, text: string) {
  const size = Math.max(2, Math.ceil(text.length / 160));
  for (let i = 0; i < text.length; i += size) {
    editor.insertInlineContent(text.slice(i, i + size), {
      updateSelection: true,
    });
    await sleep(18);
  }
}

/** Adds one block per line after/before `ref`, typing each in. */
async function typeBlocks(
  editor: TypeEditor,
  lines: string[],
  type: "bulletListItem" | "paragraph",
  ref: Block,
  placement: "before" | "after",
  lead?: Block,
) {
  let anchor = ref;
  let where = placement;
  if (lead) {
    anchor = editor.insertBlocks([lead], anchor, where)[0];
    where = "after";
  }
  for (const line of lines) {
    const [block] = editor.insertBlocks(
      [{ type, content: "" } as unknown as Block],
      anchor,
      where,
    );
    editor.setTextCursorPosition(block, "end");
    await typeText(editor, line);
    anchor = block;
    where = "after";
  }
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
      const ed = editor as unknown as TypeEditor;
      if (action === "summarize") {
        const ref = editor.getTextCursorPosition().block;
        await typeBlocks(ed, toLines(result), "bulletListItem", ref, "after");
      } else {
        const flat = result.replace(/\s*\n+\s*/g, " ").trim();
        const size = Math.max(2, Math.ceil(flat.length / 160));
        // First chunk replaces the selection, the rest follow the cursor.
        ed.insertInlineContent(flat.slice(0, size), { updateSelection: true });
        await sleep(18);
        await typeText(ed, flat.slice(size));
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
      <option value="">{busy ? "⏳ AI…" : "✨ AI"}</option>
      {TEXT_ACTIONS.map((a) => (
        <option key={a.id} value={a.id}>
          {a.label}
        </option>
      ))}
    </select>
  );
}

type EditorLike = { document: Block[] };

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
      await typeBlocks(
        editor as unknown as TypeEditor,
        toLines(result),
        "bulletListItem",
        editor.document[0],
        "before",
        {
          type: "callout",
          props: { tone: "info" },
          content: "Ringkasan (AI)",
        } as unknown as Block,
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
      await typeBlocks(
        editor as unknown as TypeEditor,
        toLines(result),
        "paragraph",
        editor.document[editor.document.length - 1],
        "after",
      );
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
