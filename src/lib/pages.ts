import type { PageSummary } from "./api";

export type PageNode = PageSummary & { children: PageNode[] };

export function buildPageTree(pages: PageSummary[]): PageNode[] {
  const map = new Map<string, PageNode>();
  for (const p of pages) {
    map.set(p.id, { ...p, children: [] });
  }
  const roots: PageNode[] = [];
  for (const node of map.values()) {
    if (node.parent_id && map.has(node.parent_id)) {
      map.get(node.parent_id)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  const sortRec = (nodes: PageNode[]) => {
    nodes.sort((a, b) => a.created_at.localeCompare(b.created_at));
    nodes.forEach((n) => sortRec(n.children));
  };
  sortRec(roots);
  return roots;
}

export function listRootPages(pages: PageSummary[]): PageSummary[] {
  return pages
    .filter((p) => !p.parent_id)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

function newBlockId(): string {
  return crypto.randomUUID();
}

export function appendPageLinkBlock(
  contentJson: string,
  child: { id: string; title: string; icon: string },
): string {
  let blocks: Record<string, unknown>[] = [];
  try {
    const parsed = JSON.parse(contentJson);
    if (Array.isArray(parsed)) blocks = parsed;
  } catch {
    blocks = [];
  }
  blocks.push({
    id: newBlockId(),
    type: "pageLink",
    props: {
      pageId: child.id,
      title: child.title || "Untitled",
      icon: child.icon || "📄",
    },
    children: [],
  });
  return JSON.stringify(blocks);
}

export function extractLinkedPageIds(contentJson: string): string[] {
  const ids = new Set<string>();
  try {
    const walk = (nodes: unknown) => {
      if (!Array.isArray(nodes)) return;
      for (const node of nodes) {
        if (!node || typeof node !== "object") continue;
        const n = node as Record<string, unknown>;
        if (n.type === "pageLink" && n.props && typeof n.props === "object") {
          const pageId = (n.props as { pageId?: string }).pageId;
          if (pageId) ids.add(pageId);
        }
        if (Array.isArray(n.content)) {
          for (const inline of n.content) {
            if (!inline || typeof inline !== "object") continue;
            const i = inline as { type?: string; href?: string };
            if (i.type === "link" && typeof i.href === "string") {
              const m = i.href.match(/^noota:\/\/page\/(.+)$/);
              if (m?.[1]) ids.add(m[1]);
            }
          }
        }
        if (n.children) walk(n.children);
      }
    };
    walk(JSON.parse(contentJson));
  } catch {
    // ignore
  }
  return [...ids];
}

export function displayTitle(title: string): string {
  const t = title.trim();
  return t.length ? t : "Untitled";
}
