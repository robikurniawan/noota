import { useCallback, useEffect, useRef, useState } from "react";

type Props = {
  pageId: string;
  /** Subscribe to document changes; returns an unsubscribe function. */
  onDocChange: (cb: () => void) => () => void;
};

type HighlightRegistry = {
  set: (name: string, value: unknown) => void;
  delete: (name: string) => void;
};

const registry = (): HighlightRegistry | null =>
  (CSS as unknown as { highlights?: HighlightRegistry }).highlights || null;

const HighlightCtor = (
  window as unknown as { Highlight?: new (...r: Range[]) => unknown }
).Highlight;

function collectRanges(query: string, matchCase: boolean): Range[] {
  const root = document.querySelector(".bn-editor");
  if (!root || !query) return [];
  const needle = matchCase ? query : query.toLowerCase();
  const ranges: Range[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const parent = node.parentElement;
    if (parent && !parent.closest(".toc-block")) {
      const text = node.textContent || "";
      const hay = matchCase ? text : text.toLowerCase();
      let from = 0;
      for (;;) {
        const at = hay.indexOf(needle, from);
        if (at < 0) break;
        const r = document.createRange();
        r.setStart(node, at);
        r.setEnd(node, at + needle.length);
        ranges.push(r);
        from = at + needle.length;
      }
    }
    node = walker.nextNode();
  }
  return ranges;
}

export function FindInPage({ pageId, onDocChange }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [count, setCount] = useState(0);
  const [index, setIndex] = useState(0);
  const rangesRef = useRef<Range[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const clearHighlights = useCallback(() => {
    const reg = registry();
    reg?.delete("noota-find");
    reg?.delete("noota-find-current");
  }, []);

  const paint = useCallback(
    (ranges: Range[], current: number, scroll: boolean) => {
      const reg = registry();
      if (!reg || !HighlightCtor) return;
      if (!ranges.length) {
        clearHighlights();
        return;
      }
      reg.set("noota-find", new HighlightCtor(...ranges));
      reg.set("noota-find-current", new HighlightCtor(ranges[current]));
      if (scroll) {
        ranges[current].startContainer.parentElement?.scrollIntoView({
          block: "center",
          behavior: "smooth",
        });
      }
    },
    [clearHighlights],
  );

  const run = useCallback(
    (keepIndex: boolean, scroll: boolean) => {
      const ranges = collectRanges(query, matchCase);
      rangesRef.current = ranges;
      setCount(ranges.length);
      setIndex((cur) => {
        const next = keepIndex ? Math.min(cur, Math.max(0, ranges.length - 1)) : 0;
        paint(ranges, next, scroll);
        return next;
      });
    },
    [query, matchCase, paint],
  );

  // ⌘F / Ctrl+F opens the bar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setOpen(true);
        window.setTimeout(() => {
          inputRef.current?.focus();
          inputRef.current?.select();
        }, 0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Re-search when the query or options change.
  useEffect(() => {
    if (!open) return;
    run(false, true);
  }, [open, query, matchCase, run]);

  // Keep highlights fresh while the user edits.
  useEffect(() => {
    if (!open || !query) return;
    let timer = 0;
    const off = onDocChange(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => run(true, false), 200);
    });
    return () => {
      window.clearTimeout(timer);
      off();
    };
  }, [open, query, onDocChange, run]);

  // Close when switching pages.
  useEffect(() => {
    setOpen(false);
  }, [pageId]);

  useEffect(() => {
    if (!open) {
      clearHighlights();
      setCount(0);
    }
    return clearHighlights;
  }, [open, clearHighlights]);

  function step(dir: 1 | -1) {
    const ranges = rangesRef.current;
    if (!ranges.length) return;
    const next = (index + dir + ranges.length) % ranges.length;
    setIndex(next);
    paint(ranges, next, true);
  }

  if (!open) return null;

  return (
    <div className="find-bar" role="search">
      <input
        ref={inputRef}
        type="text"
        value={query}
        placeholder="Find in page"
        spellCheck={false}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            step(e.shiftKey ? -1 : 1);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      <span className="find-count">
        {query ? (count ? `${index + 1}/${count}` : "0") : ""}
      </span>
      <button
        type="button"
        className={matchCase ? "on" : ""}
        title="Match case"
        onClick={() => setMatchCase((v) => !v)}
      >
        Aa
      </button>
      <button type="button" title="Previous (⇧↵)" onClick={() => step(-1)}>
        ↑
      </button>
      <button type="button" title="Next (↵)" onClick={() => step(1)}>
        ↓
      </button>
      <button type="button" title="Close (Esc)" onClick={() => setOpen(false)}>
        ✕
      </button>
    </div>
  );
}
