import { useState } from "react";

export type ExportFormat = "pdf" | "html" | "markdown";
export type PaperFormat = "a4" | "letter";

export type ExportOptions = {
  format: ExportFormat;
  paper: PaperFormat;
  scalePercent: number;
};

type Props = {
  onCancel: () => void;
  onExport: (opts: ExportOptions) => void;
  initialScale?: number;
};

export function ExportDialog({ onCancel, onExport, initialScale = 100 }: Props) {
  const [format, setFormat] = useState<ExportFormat>("pdf");
  const [paper, setPaper] = useState<PaperFormat>("a4");
  const [scale, setScale] = useState(String(initialScale));

  function commit() {
    const n = Number(scale);
    const scalePercent = Number.isFinite(n)
      ? Math.min(200, Math.max(10, Math.round(n)))
      : 100;
    onExport({ format, paper, scalePercent });
  }

  return (
    <div className="export-modal-backdrop" onMouseDown={onCancel}>
      <div
        className="export-modal"
        role="dialog"
        aria-labelledby="export-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h3 id="export-title">Export</h3>
        <div className="export-row">
          <span>Export format</span>
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as ExportFormat)}
          >
            <option value="pdf">PDF</option>
            <option value="html">HTML</option>
            <option value="markdown">Markdown</option>
          </select>
        </div>
        {format === "pdf" ? (
          <>
            <div className="export-row">
              <span>Page format</span>
              <select
                value={paper}
                onChange={(e) => setPaper(e.target.value as PaperFormat)}
              >
                <option value="a4">A4</option>
                <option value="letter">Letter</option>
              </select>
            </div>
            <div className="export-row">
              <span>Scale percent</span>
              <input
                className="export-scale"
                type="number"
                min={10}
                max={200}
                value={scale}
                onChange={(e) => setScale(e.target.value)}
              />
            </div>
          </>
        ) : null}
        <div className="export-modal-actions">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="primary" onClick={commit}>
            Export
          </button>
        </div>
      </div>
    </div>
  );
}