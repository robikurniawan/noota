import { useCallback, useEffect, useState } from "react";
import {
  emptyTrashedPages,
  listTrash,
  purgeTrashedPage,
  restoreTrashedPage,
  type PageSummary,
} from "../lib/api";
import { displayTitle } from "../lib/pages";

type Props = {
  open: boolean;
  onClose: () => void;
  onRestored: () => void;
};

export function TrashPanel({ open, onClose, onRestored }: Props) {
  const [items, setItems] = useState<PageSummary[]>([]);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setItems(await listTrash());
  }, []);

  useEffect(() => {
    if (!open) return;
    void refresh();
  }, [open, refresh]);

  if (!open) return null;

  return (
    <div
      className="trash-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="trash-panel" role="dialog" aria-label="Trash">
        <div className="trash-top">
          <div>
            <h3>Trash</h3>
            <p className="trash-sub">Deleted pages stay here until emptied.</p>
          </div>
          <button type="button" className="layout-btn" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="trash-actions">
          <button
            type="button"
            disabled={busy || !items.length}
            onClick={() => {
              if (!window.confirm("Permanently delete all trashed pages?")) {
                return;
              }
              setBusy(true);
              void emptyTrashedPages()
                .then(() => refresh())
                .then(onRestored)
                .finally(() => setBusy(false));
            }}
          >
            Empty trash
          </button>
        </div>

        <div className="trash-list">
          {!items.length ? (
            <div className="trash-empty">Trash is empty</div>
          ) : (
            items.map((p) => (
              <div key={p.id} className="trash-row">
                <span className="page-icon">{p.icon || "📄"}</span>
                <div className="trash-meta">
                  <strong>{displayTitle(p.title)}</strong>
                  <small>
                    Deleted{" "}
                    {p.deleted_at
                      ? new Date(p.deleted_at).toLocaleString()
                      : "—"}
                  </small>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    void restoreTrashedPage(p.id)
                      .then(() => refresh())
                      .then(onRestored)
                      .finally(() => setBusy(false));
                  }}
                >
                  Restore
                </button>
                <button
                  type="button"
                  className="danger-text"
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm("Delete permanently?")) return;
                    setBusy(true);
                    void purgeTrashedPage(p.id)
                      .then(() => refresh())
                      .then(onRestored)
                      .finally(() => setBusy(false));
                  }}
                >
                  Delete
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
