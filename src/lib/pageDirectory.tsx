import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { PageSummary } from "./api";
import { displayTitle } from "./pages";

export const PageDirectoryContext = createContext<Map<string, PageSummary>>(
  new Map(),
);

export function PageDirectoryProvider({
  pages,
  children,
}: {
  pages: PageSummary[];
  children: ReactNode;
}) {
  const map = useMemo(
    () => new Map(pages.map((p) => [p.id, p])),
    [pages],
  );
  return (
    <PageDirectoryContext.Provider value={map}>
      {children}
    </PageDirectoryContext.Provider>
  );
}

export function usePageDirectoryMap() {
  return useContext(PageDirectoryContext);
}

export function resolvePageLinkLabel(
  pageId: string,
  fallbackTitle: string,
  fallbackIcon: string,
  map: Map<string, PageSummary>,
): { title: string; icon: string } {
  const live = map.get(pageId);
  if (live) {
    return { title: displayTitle(live.title), icon: live.icon || "📄" };
  }
  return {
    title: displayTitle(fallbackTitle || "Untitled"),
    icon: fallbackIcon || "📄",
  };
}