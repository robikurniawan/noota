import { useEffect, useMemo, useRef, useState } from "react";
import { searchAllPages, type SearchHit } from "../lib/api";
import { displayTitle } from "../lib/pages";

type Props = {
  open: boolean;
  onClose: () => void;
  onOpenPage: (id: string) => void;
  onOpenTrash?: () => void;
};

export function SpotlightSearch({
  open,
  onClose,
  onOpenPage,
  onOpenTrash,
}: Props) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setHits([]);
    setActive(0);
    window.setTimeout(() => inputRef.current?.focus(), 30);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (timer.current) window.clearTimeout(timer.current);
    const q = query.trim();
    if (!q) {
      setHits([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    timer.current = window.setTimeout(() => {
      void searchAllPages(q, 36)
        .then((rows) => {
          setHits(rows);
          setActive(0);
        })
        .finally(() => setLoading(false));
    }, 120);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [query, open]);

  const actions = useMemo(() => {
    const list: { id: string; kind: "page" | "action"; hit?: SearchHit }[] =
      hits.map((h) => ({ id: h.id, kind: "page" as const, hit: h }));
    if (onOpenTrash && "trash".includes(query.trim().toLowerCase())) {
      list.push({ id: "__trash__", kind: "action" });
    }
    return list;
  }, [hits, onOpenTrash, query]);

  if (!open) return null;

  function choose(index: number) {
    const item = actions[index];
    if (!item) return;
    if (item.kind === "action") {
      onOpenTrash?.();
      onClose();
      return;
    }
    onOpenPage(item.id);
    onClose();
  }

  return (
    <div
      className="spotlight-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="spotlight-panel"
        role="dialog"
        aria-label="Search"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => Math.min(actions.length - 1, i + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => Math.max(0, i - 1));
          } else if (e.key === "Enter") {
            e.preventDefault();
            choose(active);
          }
        }}
      >
        <div className="spotlight-input-row">
          <span className="spotlight-glyph">⌕</span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search pages and content…"
            autoComplete="off"
            spellCheck={false}
          />
          <kbd>esc</kbd>
        </div>
        <div className="spotlight-results">
          {!query.trim() ? (
            <div className="spotlight-empty">
              Type to search titles and page content
            </div>
          ) : loading && !hits.length ? (
            <div className="spotlight-empty">Searching…</div>
          ) : !actions.length ? (
            <div className="spotlight-empty">No matches</div>
          ) : (
            actions.map((item, i) => {
              if (item.kind === "action") {
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`spotlight-row ${i === active ? "active" : ""}`}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => choose(i)}
                  >
                    <span className="spotlight-icon">🗑</span>
                    <span className="spotlight-meta">
                      <span className="spotlight-title">Trash</span>
                      <span className="spotlight-snippet">
                        Open recycle bin
                      </span>
                    </span>
                  </button>
                );
              }
              const hit = item.hit!;
              return (
                <button
                  key={hit.id}
                  type="button"
                  className={`spotlight-row ${i === active ? "active" : ""}`}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(i)}
                >
                  <span className="spotlight-icon">{hit.icon || "📄"}</span>
                  <span className="spotlight-meta">
                    <span className="spotlight-title">
                      {displayTitle(hit.title)}
                      <span className="spotlight-kind">
                        {hit.match_kind === "content" ? "Content" : "Title"}
                      </span>
                    </span>
                    {hit.snippet ? (
                      <span className="spotlight-snippet">{hit.snippet}</span>
                    ) : null}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
