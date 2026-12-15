import { createReactBlockSpec } from "@blocknote/react";
import { useBlockNoteEditor } from "@blocknote/react";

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

function TocView() {
  const editor = useBlockNoteEditor();
  const headings = collectHeadings(editor.document as unknown[]);

  return (
    <div className="toc-block" contentEditable={false}>
      <div className="toc-title">Table of Contents</div>
      {!headings.length ? (
        <div className="toc-empty">
          Headings on this page will appear here automatically.
        </div>
      ) : (
        <ol className="toc-list">
          {headings.map((h, i) => (
            <li
              key={`${h.id}-${i}`}
              className={`toc-item level-${Math.min(3, Math.max(1, h.level))}`}
              onClick={() => {
                if (!h.id) return;
                try {
                  editor.setTextCursorPosition(h.id, "start");
                  editor.focus();
                } catch {
                  // ignore
                }
              }}
            >
              {h.text}
            </li>
          ))}
        </ol>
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
