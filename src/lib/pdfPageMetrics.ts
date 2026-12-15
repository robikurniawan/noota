/** Shared metrics so editor page guides match PDF paper + export scale. */

export type PaperFormat = "a4" | "letter";

const PAPER: Record<PaperFormat, { w: number; h: number }> = {
  a4: { w: 595.28, h: 841.89 },
  letter: { w: 612, h: 792 },
};

/** Same margin formula as exportBlocksToPdf. */
export function pdfMarginPt(scalePercent = 100): number {
  const scale = Math.min(2, Math.max(0.1, scalePercent / 100));
  return 54 * Math.min(1, 0.7 + scale * 0.3);
}

export function pdfScaleFactor(scalePercent = 100): number {
  return Math.min(2, Math.max(0.1, scalePercent / 100));
}

/**
 * Map editor CSS px ↔ PDF layout.
 * Horizontal: content column width = PDF maxW (page − margins).
 * Vertical: one sheet of body = (pageH − 2·margin), then ÷ export scale
 * because PDF fonts grow with scale while the editor does not.
 */
export function getPdfPageMetrics(opts: {
  paper?: PaperFormat;
  scalePercent?: number;
  /** Rendered editor content column width (CSS px). */
  contentWidthPx: number;
}) {
  const paper = opts.paper === "letter" ? "letter" : "a4";
  const { w: pageW, h: pageH } = PAPER[paper];
  const scalePercent = opts.scalePercent ?? 100;
  const scale = pdfScaleFactor(scalePercent);
  const margin = pdfMarginPt(scalePercent);
  const maxW = pageW - margin * 2;
  const usableH = pageH - margin * 2;
  const contentW = Math.max(200, opts.contentWidthPx);
  const pxPerPt = contentW / maxW;
  /** Height of one exported body page in editor CSS pixels. */
  const pageHeightPx = (usableH * pxPerPt) / scale;
  return {
    paper,
    pageW,
    pageH,
    margin,
    maxW,
    scale,
    scalePercent,
    pxPerPt,
    pageHeightPx,
    /** Alias — usable body height mapped into editor space. */
    contentHeightPx: pageHeightPx,
    coverHeightPt: 132,
  };
}
