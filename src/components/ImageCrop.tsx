import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useBlockNoteEditor, useSelectedBlocks } from "@blocknote/react";

export const CROP_EVENT = "noota-crop-image";

export type CropRequest = { blockId: string; url: string; name: string };

/** Toolbar button, only visible when a single image block is selected. */
export function ImageCropButton() {
  const editor = useBlockNoteEditor();
  const selected = useSelectedBlocks(editor);
  if (selected.length !== 1 || selected[0].type !== "image") return null;
  const block = selected[0];
  const props = block.props as { url?: string; name?: string };
  if (!props.url) return null;

  return (
    <button
      type="button"
      className="bn-crop-btn"
      title="Crop image"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() =>
        window.dispatchEvent(
          new CustomEvent<CropRequest>(CROP_EVENT, {
            detail: {
              blockId: block.id,
              url: props.url!,
              name: props.name || "image",
            },
          }),
        )
      }
    >
      ✂ Crop
    </button>
  );
}

type Rect = { x: number; y: number; w: number; h: number }; // fractions 0..1
type Handle = "move" | "n" | "s" | "e" | "w" | "nw" | "ne" | "sw" | "se";

const MIN = 0.04;
const RATIOS: { label: string; value: number | null }[] = [
  { label: "Free", value: null },
  { label: "1:1", value: 1 },
  { label: "4:3", value: 4 / 3 },
  { label: "16:9", value: 16 / 9 },
  { label: "3:4", value: 3 / 4 },
];

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));

function fitRatio(ratio: number, nw: number, nh: number): Rect {
  // Largest centred rect with the given pixel aspect ratio.
  let w = 1;
  let h = (nw / ratio) / nh;
  if (h > 1) {
    h = 1;
    w = (nh * ratio) / nw;
  }
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

export function ImageCropDialog({
  request,
  onClose,
  onApply,
}: {
  request: CropRequest;
  onClose: () => void;
  onApply: (blob: Blob, mime: string) => Promise<void>;
}) {
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [rect, setRect] = useState<Rect>({ x: 0, y: 0, w: 1, h: 1 });
  const [ratio, setRatio] = useState<number | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    handle: Handle;
    startX: number;
    startY: number;
    start: Rect;
  } | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch(request.url);
        const blob = await res.blob();
        const bmp = await createImageBitmap(blob);
        if (alive) setBitmap(bmp);
      } catch {
        if (alive) setError("This image cannot be opened for cropping.");
      }
    })();
    return () => {
      alive = false;
    };
  }, [request.url]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function beginDrag(handle: Handle, e: React.PointerEvent) {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      start: rect,
    };
  }

  function onMove(e: React.PointerEvent) {
    const d = drag.current;
    const stage = stageRef.current;
    if (!d || !stage || !bitmap) return;
    const box = stage.getBoundingClientRect();
    const dx = (e.clientX - d.startX) / box.width;
    const dy = (e.clientY - d.startY) / box.height;
    const s = d.start;

    if (d.handle === "move") {
      setRect({
        ...s,
        x: clamp(s.x + dx, 0, 1 - s.w),
        y: clamp(s.y + dy, 0, 1 - s.h),
      });
      return;
    }

    let l = s.x;
    let t = s.y;
    let r = s.x + s.w;
    let b = s.y + s.h;
    const h = d.handle;
    if (h.includes("w")) l = clamp(s.x + dx, 0, r - MIN);
    if (h.includes("e")) r = clamp(s.x + s.w + dx, l + MIN, 1);
    if (h.includes("n")) t = clamp(s.y + dy, 0, b - MIN);
    if (h.includes("s")) b = clamp(s.y + s.h + dy, t + MIN, 1);

    if (ratio) {
      // keep pixel aspect ratio; width drives height unless a pure n/s drag
      const k = bitmap.width / bitmap.height;
      let w = r - l;
      let hh = b - t;
      if (h === "n" || h === "s") w = (hh * ratio) / k;
      else hh = (w * k) / ratio;
      if (h.includes("w")) l = r - w;
      else r = l + w;
      if (h.includes("n")) t = b - hh;
      else b = t + hh;
      if (l < 0 || t < 0 || r > 1 || b > 1 || w < MIN || hh < MIN) return;
    }
    setRect({ x: l, y: t, w: r - l, h: b - t });
  }

  function endDrag() {
    drag.current = null;
  }

  function pickRatio(v: number | null) {
    setRatio(v);
    if (v && bitmap) setRect(fitRatio(v, bitmap.width, bitmap.height));
  }

  async function apply() {
    if (!bitmap) return;
    setBusy(true);
    try {
      const sx = Math.round(rect.x * bitmap.width);
      const sy = Math.round(rect.y * bitmap.height);
      const sw = Math.max(1, Math.round(rect.w * bitmap.width));
      const sh = Math.max(1, Math.round(rect.h * bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas");
      ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
      const jpeg = /\.jpe?g(\?|$)/i.test(request.url + request.name);
      const mime = jpeg ? "image/jpeg" : "image/png";
      const blob: Blob | null = await new Promise((r) =>
        canvas.toBlob(r, mime, 0.92),
      );
      if (!blob) throw new Error("blob");
      await onApply(blob, mime);
    } catch {
      setError("Could not save the cropped image.");
      setBusy(false);
    }
  }

  const pxW = bitmap ? Math.round(rect.w * bitmap.width) : 0;
  const pxH = bitmap ? Math.round(rect.h * bitmap.height) : 0;
  const handles: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

  return createPortal(
    <div className="crop-overlay" role="dialog" aria-label="Crop image">
      <div className="crop-card">
        <div className="crop-head">
          <strong>Crop image</strong>
          <div className="crop-ratios">
            {RATIOS.map((r) => (
              <button
                key={r.label}
                type="button"
                className={ratio === r.value ? "on" : ""}
                onClick={() => pickRatio(r.value)}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        <div className="crop-body">
          {error ? (
            <p className="crop-error">{error}</p>
          ) : !bitmap ? (
            <p className="crop-loading">Loading…</p>
          ) : (
            <div
              className="crop-stage"
              ref={stageRef}
              style={{ aspectRatio: `${bitmap.width} / ${bitmap.height}` }}
              onPointerMove={onMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              <img src={request.url} alt="" draggable={false} />
              <div
                className="crop-box"
                style={{
                  left: `${rect.x * 100}%`,
                  top: `${rect.y * 100}%`,
                  width: `${rect.w * 100}%`,
                  height: `${rect.h * 100}%`,
                }}
                onPointerDown={(e) => beginDrag("move", e)}
              >
                {handles.map((h) => (
                  <span
                    key={h}
                    className={`crop-handle crop-${h}`}
                    onPointerDown={(e) => beginDrag(h, e)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="crop-foot">
          <span className="crop-size">
            {bitmap ? `${pxW} × ${pxH} px` : ""}
          </span>
          <button
            type="button"
            disabled={!bitmap}
            onClick={() => {
              setRatio(null);
              setRect({ x: 0, y: 0, w: 1, h: 1 });
            }}
          >
            Reset
          </button>
          <button type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="primary"
            disabled={!bitmap || busy}
            onClick={() => void apply()}
          >
            {busy ? "Saving…" : "Apply crop"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
