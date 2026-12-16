import { useEffect, useState } from "react";
import { createReactBlockSpec, useBlockNoteEditor } from "@blocknote/react";

type HeadingHit = { id: string; level: number; text: string };

function collectHeadings(blocks: unknown[]): HeadingHit[] {
  const out: HeadingHit[] = [];
  const walk = (nodes: unknown[]) => {
    for (const node of nodes) {
      if (!node || typeof node !== "object") continue;
      const b = node as {
        id?: string;
        type?: string;
        props?: { level?: number };
        content?: unknown;
        children?: unknown[];
      };
      if (b.type === "heading") {
        out.push({
          id: b.id || "",
          level: Number(b.props?.level || 1),
          text: inlineText(b.content) || "Untitled",
        });
      }
      if (b.children?.length) walk(b.children);
    }
  };
  walk(blocks);
  return out;
}

function inlineText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((n) => {
      if (!n || typeof n !== "object") return "";
      const x = n as { text?: string; content?: unknown };
      if (typeof x.text === "string") return x.text;
      return inlineText(x.content);
    })
    .join("");
}

/** Outline numbers (1, 1.1, 1.2, 2 …) relative to the shallowest heading. */
function numberHeadings(list: HeadingHit[]): string[] {
  const base = Math.min(...list.map((h) => h.level));
  const counters: number[] = [];
  return list.map((h) => {
    const depth = Math.min(2, Math.max(0, h.level - base));
    counters.length = depth + 1;
    for (let i = 0; i <= depth; i++) counters[i] = counters[i] || (i === depth ? 0 : 1);
    counters[depth] += 1;
    return counters.slice(0, depth + 1).join(".");
  });
}

function jumpTo(editor: { setTextCursorPosition: (id: string, p?: "start" | "end") => void }, id: string) {
  if (!id) return;
  const el = document.querySelector<HTMLElement>(
    `.bn-block-outer[data-id="${CSS.escape(id)}"]`,
  );
  el?.scrollIntoView({ behavior: "smooth", block: "start" });
  try {
    editor.setTextCursorPosition(id, "end");
  } catch {
    // ignore
  }
  if (el) {
    el.classList.add("toc-flash");
    window.setTimeout(() => el.classList.remove("toc-flash"), 1200);
  }
}

function TocView() {
  const editor = useBlockNoteEditor();
  const [headings, setHeadings] = useState<HeadingHit[]>(() =>
    collectHeadings(editor.document as unknown[]),
  );

  useEffect(() => {
    let timer = 0;
    const off = editor.onChange(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const next = collectHeadings(editor.document as unknown[]);
        setHeadings((cur) =>
          JSON.stringify(cur) === JSON.stringify(next) ? cur : next,
        );
      }, 150);
    });
    return () => {
      window.clearTimeout(timer);
      if (typeof off === "function") off();
    };
  }, [editor]);

  const numbers = headings.length ? numberHeadings(headings) : [];
  const base = headings.length ? Math.min(...headings.map((h) => h.level)) : 1;

  return (
    <div className="toc-block" contentEditable={false}>
      <div className="toc-title">Table of Contents</div>
      {!headings.length ? (
        <div className="toc-empty">
          Add headings (H1–H3) and they will be listed here automatically.
        </div>
      ) : (
        <ul className="toc-list">
          {headings.map((h, i) => (
            <li key={`${h.id}-${i}`}>
              <button
                type="button"
                className={`toc-item level-${Math.min(3, Math.max(1, h.level - base + 1))}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => jumpTo(editor as never, h.id)}
              >
                <span className="toc-num">{numbers[i]}</span>
                <span className="toc-text">{h.text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export const tableOfContents = createReactBlockSpec(
  {
    type: "tableOfContents",
    propSchema: {},
    content: "none",
  },
  {
    render: () => <TocView />,
  },
);
