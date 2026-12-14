/** Flatten BlockNote JSON into searchable plain text. */
export function contentToPlainText(contentJson: string): string {
  try {
    const blocks = JSON.parse(contentJson);
    if (!Array.isArray(blocks)) return "";
    return walk(blocks).replace(/\s+/g, " ").trim();
  } catch {
    return "";
  }
}

function walk(nodes: unknown[]): string {
  const parts: string[] = [];
  for (const node of nodes) {
    if (!node || typeof node !== "object") continue;
    const n = node as {
      type?: string;
      props?: Record<string, unknown>;
      content?: unknown;
      children?: unknown[];
    };
    if (typeof n.content === "string") {
      parts.push(n.content);
    } else if (Array.isArray(n.content)) {
      parts.push(inlineText(n.content));
      if (
        n.content[0] &&
        typeof n.content[0] === "object" &&
        (n.content[0] as { type?: string }).type === "tableContent"
      ) {
        const rows = (n.content[0] as { rows?: { cells?: unknown[] }[] }).rows;
        for (const row of rows || []) {
          for (const cell of row.cells || []) {
            parts.push(cellText(cell));
          }
        }
      }
    } else if (n.content && typeof n.content === "object") {
      const tc = n.content as { type?: string; rows?: { cells?: unknown[] }[] };
      if (tc.type === "tableContent") {
        for (const row of tc.rows || []) {
          for (const cell of row.cells || []) {
            parts.push(cellText(cell));
          }
        }
      }
    }
    if (n.props?.caption) parts.push(String(n.props.caption));
    if (n.props?.title) parts.push(String(n.props.title));
    if (n.props?.code) parts.push(String(n.props.code));
    if (n.children?.length) parts.push(walk(n.children));
  }
  return parts.filter(Boolean).join(" ");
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

function cellText(cell: unknown): string {
  if (cell == null) return "";
  if (typeof cell === "string") return cell;
  if (Array.isArray(cell)) return inlineText(cell);
  if (typeof cell === "object") {
    const c = cell as { content?: unknown; text?: string };
    if (c.content != null) return cellText(c.content);
    return c.text || "";
  }
  return String(cell);
}

export function makeSnippet(text: string, query: string, radius = 48): string {
  const hay = text.toLowerCase();
  const q = query.toLowerCase().trim();
  if (!q) return text.slice(0, radius * 2);
  const idx = hay.indexOf(q);
  if (idx < 0) return text.slice(0, radius * 2);
  const start = Math.max(0, idx - radius);
  const end = Math.min(text.length, idx + q.length + radius);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < text.length ? "…" : "";
  return prefix + text.slice(start, end) + suffix;
}
