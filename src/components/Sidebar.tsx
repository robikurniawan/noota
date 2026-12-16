import { useMemo, useState } from "react";
import type { PageSummary } from "../lib/api";
import { displayTitle, listRootPages } from "../lib/pages";
import {
  loadRecentCollapsed,
  saveRecentCollapsed,
} from "../lib/sidebarLayout";

type Props = {
  pages: PageSummary[];
  recentIds: string[];
  activeId: string | null;
  width: number;
  onOpen: (id: string) => void;
  onNewRoot: () => void;
  onNewChild: (parentId: string) => void;
  onDelete: (id: string) => void;
  onCollapse: () => void;
  onOpenSearch: () => void;
  onOpenTrash: () => void;
  onOpenFiles: () => void;
};

export function Sidebar({
  pages,
  recentIds,
  activeId,
  width,
  onOpen,
  onNewRoot,
  onNewChild,
  onDelete,
  onCollapse,
  onOpenSearch,
  onOpenTrash,
  onOpenFiles,
}: Props) {
  const roots = useMemo(() => listRootPages(pages), [pages]);
  const byId = useMemo(() => new Map(pages.map((p) => [p.id, p])), [pages]);
  const [recentCollapsed, setRecentCollapsed] = useState(() =>
    loadRecentCollapsed(),
  );

  const recentPages = useMemo(
    () =>
      recentIds
        .map((id) => byId.get(id))
        .filter((p): p is PageSummary => !!p),
    [recentIds, byId],
  );

  function toggleRecent() {
    const next = !recentCollapsed;
    setRecentCollapsed(next);
    saveRecentCollapsed(next);
  }

  return (
    <aside className="sidebar" style={{ width }}>
      <div className="sidebar-top">
        <div className="sidebar-brand">
          <div className="workspace-mark" aria-hidden>
            <img
              className="workspace-logo workspace-logo-light"
              src="/noota-logo.png"
              alt=""
            />
            <img
              className="workspace-logo workspace-logo-dark"
              src="/noota-logo-dark.png"
              alt=""
            />
          </div>
          <div className="sidebar-brand-text">
            <div className="workspace-name">Noota</div>
            <div className="workspace-sub">Private workspace</div>
          </div>
          <button
            type="button"
            className="layout-btn"
            title="Hide sidebar"
            onClick={onCollapse}
          >
            «
          </button>
        </div>

        <button
          type="button"
          className="search search-launch"
          onClick={onOpenSearch}
        >
          <span>⌕</span>
          <span className="search-placeholder">Search pages & content…</span>
          <kbd>⌘K</kbd>
        </button>

        <nav className="quick">
          <button type="button" className="nav-btn" onClick={onNewRoot}>
            <svg className="nav-ico" viewBox="0 0 24 24" aria-hidden>
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span>New page</span>
          </button>
          <button type="button" className="nav-btn" onClick={onOpenFiles}>
            <svg className="nav-ico" viewBox="0 0 24 24" aria-hidden>
              <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2V17.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
            </svg>
            <span>Files</span>
          </button>
        </nav>
      </div>

      {recentPages.length > 0 ? (
        <div className="recent-section">
          <button
            type="button"
            className="section-toggle"
            onClick={toggleRecent}
          >
            <span className="section-chevron">
              {recentCollapsed ? "›" : "▾"}
            </span>
            Recents
          </button>
          {!recentCollapsed ? (
            <div className="page-tree recent-list">
              {recentPages.map((p) => (
                <RootRow
                  key={`recent-${p.id}`}
                  page={p}
                  activeId={activeId}
                  onOpen={onOpen}
                  onNewChild={onNewChild}
                  onDelete={onDelete}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="section-label">Pages</div>
      <div className="page-tree">
        {roots.map((p) => (
          <RootRow
            key={p.id}
            page={p}
            activeId={activeId}
            onOpen={onOpen}
            onNewChild={onNewChild}
            onDelete={onDelete}
          />
        ))}
      </div>

      <div className="sidebar-foot">
        <button type="button" className="trash-link" onClick={onOpenTrash}>
          🗑 Trash
        </button>
        <small>{pages.length} pages</small>
      </div>
    </aside>
  );
}

function RootRow({
  page,
  activeId,
  onOpen,
  onNewChild,
  onDelete,
}: {
  page: PageSummary;
  activeId: string | null;
  onOpen: (id: string) => void;
  onNewChild: (parentId: string) => void;
  onDelete: (id: string) => void;
}) {
  const title = displayTitle(page.title);
  return (
    <div className={`page-row ${activeId === page.id ? "active" : ""}`}>
      <button type="button" className="page-main" onClick={() => onOpen(page.id)}>
        <span className="page-icon">{page.icon}</span>
        <span className="page-title">{title}</span>
      </button>
      <div className="row-actions">
        <button
          type="button"
          title="Add sub-page"
          onClick={() => onNewChild(page.id)}
        >
          +
        </button>
        <button type="button" title="Delete" onClick={() => onDelete(page.id)}>
          ×
        </button>
      </div>
    </div>
  );
}