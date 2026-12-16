import { jsPDF } from "jspdf";
import * as pdfjs from "pdfjs-dist";
import { invoke } from "@tauri-apps/api/core";
import type { BlockNoteEditor } from "@blocknote/core";
import { pdfMarginPt } from "./pdfPageMetrics";
import {
  coverWantsDarkLogo,
  renderGeneratedCover,
  type PdfCoverStyle,
} from "./pdfCovers";
const CALLOUT_EMOJI: Record<string, string> = {
  idea: "💡",
  info: "ℹ️",
  warning: "⚠️",
  success: "✅",
  danger: "🚫",
};

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

type Inline = {
  type?: string;
  text?: string;
  styles?: Record<string, boolean>;
  content?: Inline[];
};

type PdfBlock = {
  type?: string;
  props?: Record<string, unknown>;
  content?: Inline[] | unknown;
  children?: PdfBlock[];
};

type PdfOptions = {
  filePath: string;
  title: string;
  icon: string;
  coverSrc?: string;
  coverPositionY?: number;
  blocks: PdfBlock[];
  scalePercent?: number;
  paper?: "a4" | "letter";
  /** Editor content width in CSS px — used to map image previewWidth → PDF. */
  contentWidthPx?: number;
  footerBorder?: {
    enabled: boolean;
    color1: string;
    color2: string;
    thickness1: number;
    thickness2: number;
    gap?: number;
  };
  /** Auto-generated full-page front + back covers. */
  generatedCovers?: {
    enabled: boolean;
    style: PdfCoverStyle;
  };
};

type RichRun = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  link?: boolean;
  font?: string;
};

function flattenRuns(content: unknown): RichRun[] {
  if (typeof content === "string") return [{ text: content }];
  if (!Array.isArray(content)) return [];
  const out: RichRun[] = [];
  for (const n of content as Inline[]) {
    if (!n) continue;
    if (n.type === "text") {
      const styles = (n.styles || {}) as Record<string, unknown>;
      out.push({
        text: n.text || "",
        bold: !!styles.bold,
        italic: !!styles.italic,
        code: !!styles.code,
        font: typeof styles.font === "string" ? styles.font : undefined,
      });
    } else if (n.type === "link") {
      const inner = flattenRuns(n.content);
      if (inner.length) {
        inner.forEach((r) => out.push({ ...r, link: true }));
      } else if (n.text) {
        out.push({ text: n.text, link: true });
      }
    } else {
      out.push(...flattenRuns(n.content));
    }
  }
  return out.filter((r) => r.text);
}

function inlineText(content: unknown): string {
  return flattenRuns(content)
    .map((r) => r.text)
    .join("");
}

function isInlineNode(n: unknown): boolean {
  if (!n || typeof n !== "object") return false;
  const t = (n as Inline).type;
  return t === "text" || t === "link" || typeof (n as Inline).text === "string";
}

function cellText(cell: unknown): string {
  if (cell == null) return "";
  if (typeof cell === "string") return cell;
  if (Array.isArray(cell)) {
    if (!cell.length) return "";
    if (Array.isArray(cell[0])) return cell.map(cellText).join(" ");
    if (isInlineNode(cell[0])) return inlineText(cell);
    return cell.map(cellText).join(" ");
  }
  if (typeof cell === "object") {
    const c = cell as {
      type?: string;
      content?: unknown;
      text?: string;
      props?: { text?: string };
    };
    if (isInlineNode(c)) return inlineText([c]);
    if (c.content != null) return cellText(c.content);
    return c.text || c.props?.text || "";
  }
  return String(cell);
}

function tableRows(block: PdfBlock): string[][] {
  const raw = block.content as {
    rows?: { cells?: unknown[] }[];
    type?: string;
  };
  const rows = raw?.rows;
  if (!Array.isArray(rows) || !rows.length) return [];
  return rows.map((row) => {
    const cells = Array.isArray(row?.cells) ? row.cells : [];
    return cells.map((cell) => cellText(cell).trim());
  });
}

async function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function fitBox(
  nw: number,
  nh: number,
  maxW: number,
  maxH: number,
): { w: number; h: number } {
  if (nw <= 0 || nh <= 0) return { w: maxW, h: maxH };
  const ratio = nw / nh;
  let w = maxW;
  let h = w / ratio;
  if (h > maxH) {
    h = maxH;
    w = h * ratio;
  }
  return { w, h };
}

const UI_FONT = 'Inter, ui-sans-serif, -apple-system, "Segoe UI", sans-serif';
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"';

function renderIconLabel(
  icon: string,
  text: string,
  maxWidth: number,
  fontSize: number,
  weight = "700",
): { dataUrl: string; w: number; h: number } | null {
  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) return null;
  measure.font = `${weight} ${fontSize}px ${UI_FONT}`;
  const iconBox = icon.trim() ? fontSize * 1.15 : 0;
  const gap = icon.trim() ? fontSize * 0.32 : 0;
  const textMax = Math.max(40, maxWidth - iconBox - gap);
  const words = (text || "").split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const trial = cur ? `${cur} ${word}` : word;
    if (measure.measureText(trial).width > textMax && cur) {
      lines.push(cur);
      cur = word;
    } else {
      cur = trial;
    }
  }
  if (cur) lines.push(cur);
  if (!lines.length) lines.push("");
  const lineH = fontSize * 1.28;
  const height = Math.max(iconBox || lineH, lines.length * lineH);
  const dpr = 2;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(maxWidth * dpr);
  canvas.height = Math.ceil(height * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, maxWidth, height);
  const firstMid = lineH / 2;
  if (icon.trim()) {
    ctx.font = `${fontSize * 1.02}px ${EMOJI_FONT}, ${UI_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(icon.trim(), iconBox / 2, firstMid);
  }
  ctx.fillStyle = "#111111";
  ctx.font = `${weight} ${fontSize}px ${UI_FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  lines.forEach((line, i) => {
    ctx.fillText(line, iconBox + gap, firstMid + i * lineH);
  });
  return {
    dataUrl: canvas.toDataURL("image/png"),
    w: maxWidth,
    h: height,
  };
}

function imageToJpeg(img: HTMLImageElement, quality = 0.82): string {
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0);
  return canvas.toDataURL("image/jpeg", quality);
}

const FOOTER_BRAND_URL = "https://robikurniawan.github.io";
const FOOTER_BRAND_LINK = "rkurnwn.dev";
const FOOTER_BRAND_TEXT = "Noota - your offline workspace";

/** Tiny emoji glyph for PDF footer (Helvetica has no emoji). */
function renderFooterEmoji(emoji: string, sizePt: number): {
  dataUrl: string;
  w: number;
  h: number;
} | null {
  const dpr = 3;
  const pad = 0.5;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((sizePt + pad * 2) * dpr);
  canvas.height = Math.ceil((sizePt + pad * 2) * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, sizePt + pad * 2, sizePt + pad * 2);
  ctx.font = `${sizePt}px ${EMOJI_FONT}, ${UI_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(emoji, sizePt / 2 + pad, sizePt / 2 + pad + 0.4);
  return {
    dataUrl: canvas.toDataURL("image/png"),
    w: sizePt + pad * 2,
    h: sizePt + pad * 2,
  };
}

/** Logo as PNG data URL at a small draw size (keeps transparency). */
function logoToPng(img: HTMLImageElement, sizePx: number): string {
  const canvas = document.createElement("canvas");
  const dpr = 2;
  canvas.width = Math.ceil(sizePx * dpr);
  canvas.height = Math.ceil(sizePx * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}

function coverToJpeg(
  img: HTMLImageElement,
  destW: number,
  destH: number,
  posY: number,
): string {
  const canvas = document.createElement("canvas");
  const dpr = 2;
  canvas.width = Math.round(destW * dpr);
  canvas.height = Math.round(destH * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.fillStyle = "#f1f1ef";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const scale = Math.max(
    canvas.width / img.naturalWidth,
    canvas.height / img.naturalHeight,
  );
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  const dx = (canvas.width - dw) / 2;
  const dy = (canvas.height - dh) * Math.min(1, Math.max(0, posY));
  ctx.drawImage(img, dx, dy, dw, dh);
  return canvas.toDataURL("image/jpeg", 0.78);
}

export async function exportBlocksToPdf(opts: PdfOptions): Promise<void> {
  const scale = Math.min(2, Math.max(0.1, (opts.scalePercent ?? 100) / 100));
  const paper = opts.paper === "letter" ? "letter" : "a4";
  const doc = new jsPDF({
    unit: "pt",
    format: paper,
    orientation: "portrait",
    compress: true,
  });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  // Keep in sync with src/lib/pdfPageMetrics.ts (editor page guides).
  const margin = pdfMarginPt(opts.scalePercent ?? 100);
  const maxW = pageW - margin * 2;
  const s = (n: number) => Math.max(7, n * scale);

  let y = margin;
  const title = opts.title.trim() || "Untitled";

  const ensure = (need: number) => {
    if (y + need < pageH - margin) return;
    doc.addPage();
    y = margin;
  };

  const fontFace = (run: RichRun, headingBold?: boolean) => {
    const fam = (run.font || "").toLowerCase();
    const useCourier =
      run.code ||
      fam.includes("mono") ||
      fam.includes("courier") ||
      fam.includes("consolas") ||
      fam.includes("menlo");
    const useTimes =
      fam.includes("serif") ||
      fam.includes("georgia") ||
      fam.includes("times") ||
      fam.includes("palatino") ||
      fam.includes("iowan");
    const family = useCourier ? "courier" : useTimes ? "times" : "helvetica";
    if (run.bold || headingBold) return [family, "bold"] as const;
    if (run.italic) return [family, "italic"] as const;
    return [family, "normal"] as const;
  };

  const hexRgb = (hex: string): [number, number, number] => {
    const h = hex.replace("#", "").trim();
    const full =
      h.length === 3
        ? h
            .split("")
            .map((c) => c + c)
            .join("")
        : h.padEnd(6, "0").slice(0, 6);
    const n = Number.parseInt(full, 16);
    if (!Number.isFinite(n)) return [124, 72, 238];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };

  type Align = "left" | "center" | "right" | "justify";

  const readAlign = (props: Record<string, unknown>): Align => {
    const a = String(props.textAlignment || "left");
    if (a === "center" || a === "right" || a === "justify") return a;
    return "left";
  };

  const writeRuns = (
    runs: RichRun[],
    fontSize: number,
    indent: number,
    headingBold = false,
    align: Align = "left",
    color?: [number, number, number],
  ) => {
    const width = Math.max(80, maxW - indent);
    const lh = fontSize * 1.38;
    const startX = margin + indent;
    const endX = startX + width;
    type Tok = RichRun & { w: number };
    const tokens: Tok[] = [];
    for (const run of runs) {
      const parts = run.text.split(/(\s+)/);
      for (const part of parts) {
        if (!part) continue;
        const [family, style] = fontFace(run, headingBold);
        doc.setFont(family, style);
        doc.setFontSize(fontSize);
        tokens.push({ ...run, text: part, w: doc.getTextWidth(part) });
      }
    }
    if (!tokens.length) {
      y += s(6);
      return;
    }
    const lines: Tok[][] = [[]];
    let lineW = 0;
    for (const tok of tokens) {
      const current = lines[lines.length - 1];
      if (lineW + tok.w > width && current.length && tok.text.trim()) {
        lines.push([tok]);
        lineW = tok.w;
      } else {
        current.push(tok);
        lineW += tok.w;
      }
    }
    for (const line of lines) {
      ensure(lh + 2);
      const lw = line.reduce((sum, t) => sum + t.w, 0);
      let x = startX;
      if (align === "center") x = startX + (width - lw) / 2;
      else if (align === "right") x = endX - lw;
      for (const tok of line) {
        const [family, style] = fontFace(tok, headingBold);
        doc.setFont(family, style);
        doc.setFontSize(fontSize);
        if (tok.link) doc.setTextColor(84, 36, 216);
        else if (color) doc.setTextColor(...color);
        else doc.setTextColor(17, 17, 17);
        doc.text(tok.text, x, y);
        if (tok.link) {
          doc.setDrawColor(84, 36, 216);
          doc.setLineWidth(0.4);
          doc.line(x, y + 1.5, x + tok.w, y + 1.5);
        }
        x += tok.w;
      }
      y += lh;
    }
  };

  const writeWrapped = (
    text: string,
    fontSize: number,
    indent: number,
    extra?: { bold?: boolean; color?: [number, number, number] },
  ) => {
    writeRuns(
      [{ text, bold: extra?.bold }],
      fontSize,
      indent,
      extra?.bold,
    );
  };

  const coverPages = new Set<number>();
  const brandLogo = await loadImage("/noota-logo-dark.png");
  const lightLogo = await loadImage("/noota-logo.png");
  const genCovers = opts.generatedCovers;

  const coverColors = {
    color1: opts.footerBorder?.color1 || "#7c48ee",
    color2: opts.footerBorder?.color2 || "#5424d8",
  };
  const coverStyle = genCovers?.style || "brand";
  const coverLogo = coverWantsDarkLogo(coverStyle, coverColors)
    ? brandLogo
    : lightLogo || brandLogo;

  if (genCovers?.enabled) {
    const front = await renderGeneratedCover({
      kind: "front",
      style: coverStyle,
      title,
      icon: opts.icon || "",
      pageW,
      pageH,
      logo: coverLogo,
      colors: coverColors,
    });
    if (front) {
      doc.addImage(front, "JPEG", 0, 0, pageW, pageH);
      coverPages.add(1);
      doc.addPage();
      y = margin;
    }
  }

  if (opts.coverSrc) {
    const cover = await loadImage(opts.coverSrc);
    if (cover) {
      const h = 132;
      try {
        const data = coverToJpeg(
          cover,
          pageW,
          h,
          (opts.coverPositionY ?? 50) / 100,
        );
        if (data) doc.addImage(data, "JPEG", 0, 0, pageW, h);
      } catch {
        // skip cover if canvas taint
      }
      y = h + 26;
    }
  }

  const titlePaint = renderIconLabel(opts.icon || "", title, maxW, s(24), "700");
  if (titlePaint) {
    ensure(titlePaint.h + 8);
    doc.addImage(
      titlePaint.dataUrl,
      "PNG",
      margin,
      y,
      titlePaint.w,
      titlePaint.h,
    );
    y += titlePaint.h + s(14);
  } else {
    writeWrapped(title, s(22), 0, { bold: true });
    y += s(14);
  }

  const numbers: number[] = [];

  const walk = async (blocks: PdfBlock[], depth: number) => {
    for (const block of blocks) {
      const type = block.type || "paragraph";
      const props = block.props || {};
      const runs = flattenRuns(block.content);
      const text = inlineText(block.content);
      const indent = depth * 18;
      const body = s(11);
      const align = readAlign(props);

      if (type !== "numberedListItem") numbers[depth] = 0;

      if (type === "heading") {
        const level = Number(props.level || 1);
        const size = level <= 1 ? s(16) : level === 2 ? s(13.5) : s(12);
        y += s(8);
        writeRuns(
          runs.length ? runs : [{ text, bold: true }],
          size,
          indent,
          true,
          align,
        );
        y += s(4);
      } else if (type === "bulletListItem" || type === "toggleListItem") {
        const bullet = depth > 0 ? "–" : "•";
        writeRuns([{ text: `${bullet}  ` }, ...runs], body, indent);
      } else if (type === "numberedListItem") {
        numbers[depth] = (numbers[depth] || 0) + 1;
        numbers.length = depth + 1;
        writeRuns([{ text: `${numbers[depth]}.  ` }, ...runs], body, indent);
      } else if (type === "checkListItem") {
        const mark = props.checked ? "[x]" : "[ ]";
        writeRuns([{ text: `${mark}  ` }, ...runs], body, indent);
      } else if (type === "quote") {
        y += s(6);
        const quoteRuns = (runs.length ? runs : [{ text }]).map((r) => ({
          ...r,
          italic: true,
        }));
        const lh = body * 1.38;
        const barX = margin + indent + 3;
        const barTop = y - body * 0.8;
        writeRuns(quoteRuns, body, indent + 16, false, align, [120, 120, 120]);
        const barBottom = y - lh * 0.28;
        doc.setDrawColor(187, 187, 187);
        doc.setLineWidth(3);
        doc.setLineCap("butt");
        doc.line(barX, barTop, barX, Math.max(barTop + body, barBottom));
        y += s(6);
      } else if (type === "codeBlock") {
        const body = text || String(props.code || "");
        const lines = body.split("\n");
        const fs = s(9.5);
        const boxH = Math.max(fs * 1.4 * lines.length + 12, 28);
        ensure(boxH + 8);
        doc.setFillColor(245, 245, 244);
        doc.roundedRect(margin + indent, y - 10, maxW - indent, boxH, 4, 4, "F");
        doc.setFont("courier", "normal");
        doc.setFontSize(fs);
        doc.setTextColor(17, 17, 17);
        let cy = y + 4;
        for (const line of lines) {
          doc.text(line.slice(0, 120) || " ", margin + indent + 8, cy);
          cy += fs * 1.35;
        }
        y += boxH + 6;
      } else if (type === "callout") {
        const tone = String(props.tone || "info");
        const emoji = CALLOUT_EMOJI[tone] || "ℹ️";
        const fs = s(11);
        const paint = renderIconLabel(emoji, text || " ", maxW - indent - 24, fs, "400");
        const boxH = (paint?.h || fs * 2) + 18;
        ensure(boxH + 8);
        doc.setFillColor(244, 240, 255);
        doc.setDrawColor(124, 72, 238);
        doc.roundedRect(margin + indent, y, maxW - indent, boxH, 6, 6, "FD");
        if (paint) {
          doc.addImage(
            paint.dataUrl,
            "PNG",
            margin + indent + 10,
            y + 9,
            paint.w - 10,
            paint.h,
          );
        }
        y += boxH + 8;
      } else if (type === "tableOfContents") {
        const headings: { level: number; text: string }[] = [];
        const collect = (nodes: PdfBlock[], depth = 0) => {
          for (const n of nodes) {
            if (n.type === "heading") {
              headings.push({
                level: Number(n.props?.level || 1),
                text: inlineText(n.content) || "Untitled",
              });
            }
            if (n.children?.length) collect(n.children, depth + 1);
          }
        };
        collect(opts.blocks || []);
        y += s(6);
        writeRuns([{ text: "Table of Contents", bold: true }], s(12), indent, true);
        y += s(4);
        if (!headings.length) {
          writeRuns(
            [{ text: "(No headings yet)", italic: true }],
            s(10),
            indent,
            false,
            "left",
            [140, 140, 140],
          );
        } else {
          headings.forEach((h, i) => {
            const pad = indent + (Math.min(3, Math.max(1, h.level)) - 1) * 14;
            writeRuns(
              [{ text: `${i + 1}.  ${h.text}` }],
              s(10.5),
              pad,
            );
          });
        }
        y += s(6);
      } else if (type === "image") {
        const url = String(props.url || "");
        const caption = String(props.caption || "").trim();
        const img = await loadImage(url);
        if (img) {
          const available = Math.max(40, maxW - indent);
          const preview = Number(props.previewWidth || 0);
          const editorW = Math.max(320, opts.contentWidthPx || 720);
          let targetW = available;
          if (preview > 0) {
            const ratio = preview / editorW;
            targetW = Math.min(available, available * Math.min(1, ratio));
            // Near-full in editor → use full PDF content width
            if (ratio >= 0.85) targetW = available;
          }
          const maxImgH = pageH - margin * 2 - 72;
          const { w, h } = fitBox(
            img.naturalWidth,
            img.naturalHeight,
            targetW,
            maxImgH,
          );
          ensure(h + (caption ? s(18) : 12));
          try {
            const data = imageToJpeg(img);
            if (data) {
              let x = margin + indent;
              if (align === "center") x = margin + indent + (available - w) / 2;
              else if (align === "right") x = margin + indent + (available - w);
              doc.addImage(data, "JPEG", x, y, w, h);
              y += h + (caption ? 6 : 10);
            }
          } catch {
            writeWrapped("[image]", s(10), indent);
          }
        } else if (url) {
          writeWrapped("[image]", s(10), indent);
        }
        if (caption) {
          writeRuns([{ text: caption, italic: true }], s(9), indent, false, align, [
            120, 120, 120,
          ]);
          y += s(6);
        }
      } else if (type === "divider") {
        ensure(16);
        doc.setDrawColor(220, 220, 220);
        doc.setLineWidth(0.6);
        doc.line(margin + indent, y, pageW - margin, y);
        y += 12;
      } else if (type === "pageLink") {
        const paint = renderIconLabel(
          String(props.icon || "📄"),
          String(props.title || "Untitled"),
          maxW - indent,
          s(11),
          "500",
        );
        if (paint) {
          ensure(paint.h + 4);
          doc.addImage(paint.dataUrl, "PNG", margin + indent, y, paint.w, paint.h);
          y += paint.h + 4;
        } else {
          writeWrapped(String(props.title || "Untitled"), s(11), indent);
        }
      } else if (type === "table") {
        const rows = tableRows(block);
        if (!rows.length) {
          writeWrapped("", body, indent);
        } else {
          const cols = Math.max(...rows.map((r) => r.length), 1);
          const colW = (maxW - indent) / cols;
          const pad = 5;
          const fs = s(9);
          y += 4;
          rows.forEach((row, ri) => {
            const heights = row.map((cell) => {
              doc.setFont("helvetica", ri === 0 ? "bold" : "normal");
              doc.setFontSize(fs);
              const lines = doc.splitTextToSize(cell || " ", colW - pad * 2);
              return Math.max(18, lines.length * fs * 1.3 + 8);
            });
            const rh = Math.max(...heights, 18);
            ensure(rh + 2);
            for (let ci = 0; ci < cols; ci += 1) {
              const x = margin + indent + ci * colW;
              doc.setDrawColor(210, 210, 210);
              doc.setFillColor(ri === 0 ? 247 : 255, ri === 0 ? 247 : 255, ri === 0 ? 245 : 255);
              doc.rect(x, y, colW, rh, "FD");
              doc.setFont("helvetica", ri === 0 ? "bold" : "normal");
              doc.setFontSize(fs);
              doc.setTextColor(17, 17, 17);
              const cell = row[ci] || "";
              const lines: string[] = doc.splitTextToSize(cell, colW - pad * 2);
              let ty = y + fs + 4;
              for (const line of lines) {
                doc.text(line, x + pad, ty);
                ty += fs * 1.3;
              }
            }
            y += rh;
          });
          y += 8;
        }
      } else {
        if (runs.length || text) {
          writeRuns(runs.length ? runs : [{ text }], body, indent, false, align);
        }
        else y += s(6);
      }

      if (block.children?.length) {
        await walk(block.children, depth + 1);
      }
    }
  };

  await walk(opts.blocks || [], 0);

  if (genCovers?.enabled) {
    doc.addPage();
    const back = await renderGeneratedCover({
      kind: "back",
      style: coverStyle,
      title,
      icon: opts.icon || "",
      pageW,
      pageH,
      logo: coverLogo,
      colors: coverColors,
    });
    if (back) {
      doc.addImage(back, "JPEG", 0, 0, pageW, pageH);
      coverPages.add(doc.getNumberOfPages());
    }
  }

  const logoSize = 9;
  const logoData = brandLogo ? logoToPng(brandLogo, 36) : "";
  const emojiPaint = renderFooterEmoji("🔰", 7.5);

  const total = doc.getNumberOfPages();
  const border = opts.footerBorder;
  for (let i = 1; i <= total; i += 1) {
    doc.setPage(i);
    if (coverPages.has(i)) continue;

    // Dual-color border flush to the bottom edge of the page (no gap between colors).
    if (border?.enabled) {
      const t1 = Math.max(0.4, border.thickness1 || 1.5);
      const t2 = Math.max(0.3, border.thickness2 || 0.8);
      const y2 = pageH - t2 / 2;
      const y1 = pageH - t2 - t1 / 2;
      const [r1, g1, b1] = hexRgb(border.color1 || "#7c48ee");
      const [r2, g2, b2] = hexRgb(border.color2 || "#5424d8");
      doc.setDrawColor(r1, g1, b1);
      doc.setLineWidth(t1);
      doc.line(0, y1, pageW, y1);
      doc.setDrawColor(r2, g2, b2);
      doc.setLineWidth(t2);
      doc.line(0, y2, pageW, y2);
    }

    const borderReserve = border?.enabled
      ? (border.thickness1 || 1.5) + (border.thickness2 || 0.8) + 4
      : 0;
    const footerBaseline = pageH - borderReserve - 8;
    const logoY = footerBaseline - logoSize + 1.5;
    let x = margin;

    if (logoData) {
      doc.addImage(logoData, "PNG", x, logoY, logoSize, logoSize);
      x += logoSize + 3;
    }

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(138, 138, 138);
    doc.text(FOOTER_BRAND_TEXT, x, footerBaseline);
    x += doc.getTextWidth(FOOTER_BRAND_TEXT) + 2.5;

    if (emojiPaint) {
      const ey = footerBaseline - emojiPaint.h + 1.2;
      doc.addImage(
        emojiPaint.dataUrl,
        "PNG",
        x,
        ey,
        emojiPaint.w,
        emojiPaint.h,
      );
      x += emojiPaint.w + 2;
    }

    doc.setTextColor(107, 79, 216);
    doc.textWithLink(FOOTER_BRAND_LINK, x, footerBaseline, {
      url: FOOTER_BRAND_URL,
    });

    doc.setTextColor(140, 140, 140);
    doc.text(String(i), pageW - margin, footerBaseline, { align: "right" });
  }

  const bytes = Array.from(new Uint8Array(doc.output("arraybuffer")));
  await invoke("write_binary_file", { path: opts.filePath, data: bytes });
}

export async function readPdfAsPlainText(file: File): Promise<string> {
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  const chunks: string[] = [];
  for (let i = 1; i <= pdf.numPages; i += 1) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const text = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ");
    if (text.trim()) chunks.push(text.trim());
  }
  return chunks.join("\n\n");
}

export async function importPdfIntoEditor(
  editor: BlockNoteEditor,
  file: File,
): Promise<void> {
  const plain = await readPdfAsPlainText(file);
  const md = plain
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .join("\n\n");
  const blocks = await editor.tryParseMarkdownToBlocks(md || plain || " ");
  editor.replaceBlocks(editor.document, blocks);
}