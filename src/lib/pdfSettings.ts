import type { PdfCoverStyle } from "./pdfCovers";
import { PDF_COVER_STYLES } from "./pdfCovers";

export type PdfFooterBorder = {
  enabled: boolean;
  color1: string;
  color2: string;
  thickness1: number;
  thickness2: number;
  gap: number;
};

export type PdfGeneratedCovers = {
  enabled: boolean;
  style: PdfCoverStyle;
};

export type PdfPrintSettings = {
  pageDividers: boolean;
  footerBorder: PdfFooterBorder;
  generatedCovers: PdfGeneratedCovers;
};

const KEY = "noota.pdfPrintSettings";

const DEFAULTS: PdfPrintSettings = {
  pageDividers: false,
  footerBorder: {
    enabled: false,
    color1: "#7c48ee",
    color2: "#5424d8",
    thickness1: 1.5,
    thickness2: 0.8,
    gap: 0,
  },
  generatedCovers: {
    enabled: false,
    style: "brand",
  },
};

function normalizeStyle(raw: unknown): PdfCoverStyle {
  const id = String(raw || "");
  if (PDF_COVER_STYLES.some((s) => s.id === id)) return id as PdfCoverStyle;
  return "brand";
}

export function loadPdfPrintSettings(): PdfPrintSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULTS);
    const parsed = JSON.parse(raw) as Partial<PdfPrintSettings>;
    return {
      pageDividers: !!parsed.pageDividers,
      footerBorder: {
        ...DEFAULTS.footerBorder,
        ...(parsed.footerBorder || {}),
      },
      generatedCovers: {
        enabled: !!parsed.generatedCovers?.enabled,
        style: normalizeStyle(parsed.generatedCovers?.style),
      },
    };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

export function savePdfPrintSettings(next: PdfPrintSettings): void {
  localStorage.setItem(KEY, JSON.stringify(next));
}

export function hexToRgb(hex: string): [number, number, number] {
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
}
