import { useState } from "react";
import { useBlockNoteEditor, useComponentsContext } from "@blocknote/react";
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
  const Components = useComponentsContext()!;
  const editor = useBlockNoteEditor();
  const settings = useAiSettings();
  const [busy, setBusy] = useState(false);

  if (!settings.enabled) return null;

  async function run(action: TextAction) {
    const selected = editor.getSelectedText().trim();
    if (!selected) {
      announceAi({ kind: "error", text: "Select some text first." });
      return;
    }
    setBusy(true);
    announceAi({ kind: "saving", text: "AI is working…" });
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
      announceAi({ kind: "saved", text: "Done" });
    } catch (err) {
      announceAi({ kind: "error", text: errText(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Components.Generic.Menu.Root position="bottom" portalElement={null}>
      <Components.Generic.Menu.Trigger>
        <Components.FormattingToolbar.Button
          className="bn-ai-trigger"
          mainTooltip="AI"
          isDisabled={busy}
        >
          {busy ? "⏳ AI…" : "✨ AI"}
        </Components.FormattingToolbar.Button>
      </Components.Generic.Menu.Trigger>
      <Components.Generic.Menu.Dropdown className="bn-menu-dropdown">
        {TEXT_ACTIONS.map((a) => (
          <Components.Generic.Menu.Item key={a.id} onClick={() => void run(a.id)}>
            {a.label}
          </Components.Generic.Menu.Item>
        ))}
      </Components.Generic.Menu.Dropdown>
    </Components.Generic.Menu.Root>
  );
}

type EditorLike = { document: Block[] };

/** Slash-menu items; only built when AI is enabled. */
export function buildAiSlashItems(editor: EditorLike, getTitle: () => string) {
  async function summarizeHere() {
    const text = pageText(editor);
    if (!text) {
      announceAi({ kind: "error", text: "This page is empty." });
      return;
    }
    announceAi({ kind: "saving", text: "AI is summarizing…" });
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
          content: "Summary (AI)",
        } as unknown as Block,
      );
      announceAi({ kind: "saved", text: "Summary added" });
    } catch (err) {
      announceAi({ kind: "error", text: errText(err) });
    }
  }

  async function continueHere() {
    const text = pageText(editor);
    if (!text) {
      announceAi({ kind: "error", text: "Write a little first so the AI has context." });
      return;
    }
    announceAi({ kind: "saving", text: "AI is writing…" });
    try {
      const result = await continueWriting(getTitle(), text);
      await typeBlocks(
        editor as unknown as TypeEditor,
        toLines(result),
        "paragraph",
        editor.document[editor.document.length - 1],
        "after",
      );
      announceAi({ kind: "saved", text: "Continued writing" });
    } catch (err) {
      announceAi({ kind: "error", text: errText(err) });
    }
  }

  return [
    {
      title: "AI · Summarize page",
      subtext: "Add summary bullets at the top",
      group: "AI",
      aliases: ["ai", "summary", "summarize", "ringkas"],
      onItemClick: () => void summarizeHere(),
    },
    {
      title: "AI · Continue writing",
      subtext: "Add paragraphs at the end",
      group: "AI",
      aliases: ["ai", "continue", "write", "lanjut"],
      onItemClick: () => void continueHere(),
    },
  ];
}
