import { useEffect, useState, type RefObject } from "react";
import {
  getPdfPageMetrics,
  type PaperFormat,
} from "../lib/pdfPageMetrics";

type Props = {
  enabled: boolean;
  canvasRef: RefObject<HTMLDivElement | null>;
  scalePercent: number;
  paper?: PaperFormat;
  fullWidth?: boolean;
  /** Remeasure when page changes. */
  pageKey?: string;
};

function measureContentWidth(
  canvas: HTMLElement,
  fullWidth: boolean,
): number {
  const editor =
    (canvas.querySelector(".bn-editor") as HTMLElement | null) ||
    (canvas.querySelector(".editor-font-wrap") as HTMLElement | null);
  if (editor && editor.clientWidth >= 200) return editor.clientWidth;

  const inner = canvas.querySelector(".content-inner") as HTMLElement | null;
  if (inner && inner.clientWidth >= 200) {
    const cs = getComputedStyle(inner);
    const pad =
      (Number.parseFloat(cs.paddingLeft) || 0) +
      (Number.parseFloat(cs.paddingRight) || 0);
    const w = inner.clientWidth - pad;
    if (w >= 200) return w;
  }
  return fullWidth ? 1100 : 720;
}

/**
 * Soft horizontal guides marking each exported PDF page (editor only).
 * Interval matches exportBlocksToPdf: content column ↔ maxW, ÷ export scale.
 */
export function PageBreakGuides({
  enabled,
  canvasRef,
  scalePercent,
  paper = "a4",
  fullWidth = false,
  pageKey = "",
}: Props) {
  const [stepPx, setStepPx] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!enabled || !canvas) {
      setStepPx(0);
      canvas?.style.removeProperty("--page-guide");
      canvas?.classList.remove("has-page-dividers");
      return;
    }

    const measure = () => {
      const contentW = measureContentWidth(canvas, fullWidth);
      const metrics = getPdfPageMetrics({
        paper,
        scalePercent,
        contentWidthPx: contentW,
      });
      const step = Math.round(Math.max(280, metrics.pageHeightPx));
      setStepPx(step);
      canvas.style.setProperty("--page-guide", `${step}px`);
      canvas.classList.add("has-page-dividers");
    };

    measure();
    const raf = window.requestAnimationFrame(() => measure());

    const ro = new ResizeObserver(() => measure());
    ro.observe(canvas);
    const inner = canvas.querySelector(".content-inner");
    if (inner) ro.observe(inner);
    const editor = canvas.querySelector(".bn-editor");
    if (editor) ro.observe(editor);

    const mo = new MutationObserver(() => measure());
    mo.observe(canvas, { childList: true, subtree: true });

    window.addEventListener("resize", measure);
    const poll = window.setInterval(measure, 1000);

    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener("resize", measure);
      window.clearInterval(poll);
      canvas.style.removeProperty("--page-guide");
      canvas.classList.remove("has-page-dividers");
    };
  }, [enabled, canvasRef, scalePercent, paper, fullWidth, pageKey]);

  if (!enabled || stepPx <= 0) return null;

  return (
    <div className="page-break-guides-meta" aria-hidden>
      <span className="page-break-meta-label">
        Page guides · {stepPx}px · {Math.round(scalePercent)}%
      </span>
    </div>
  );
}
