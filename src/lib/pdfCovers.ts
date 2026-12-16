/** Generated full-page front/back covers for PDF export. */

export type PdfCoverStyle = "brand" | "minimal" | "dusk" | "paper" | "ink";

export const PDF_COVER_STYLES: { id: PdfCoverStyle; label: string }[] = [
  { id: "brand", label: "Gradient (footer colors)" },
  { id: "minimal", label: "Minimal light" },
  { id: "dusk", label: "Dusk" },
  { id: "paper", label: "Paper" },
  { id: "ink", label: "Ink" },
];

/** The two accent colors set for the footer border (hex). */
export type CoverColors = { color1: string; color2: string };

export type GeneratedCoverOpts = {
  kind: "front" | "back";
  style: PdfCoverStyle;
  title: string;
  icon: string;
  pageW: number;
  pageH: number;
  logo?: HTMLImageElement | null;
  colors: CoverColors;
};

type Rgb = [number, number, number];

function parseHex(hex: string, fallback: Rgb): Rgb {
  const h = hex.replace("#", "").trim();
  const full =
    h.length === 3
      ? h
          .split("")
          .map((c) => c + c)
          .join("")
      : h.padEnd(6, "0").slice(0, 6);
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n)) return fallback;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgb([r, g, b]: Rgb, a = 1): string {
  return a >= 1
    ? `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`
    : `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a})`;
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function luminance([r, g, b]: Rgb): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

type Palette = { c1: Rgb; c2: Rgb };

function readPalette(colors: CoverColors): Palette {
  return {
    c1: parseHex(colors.color1, [124, 72, 238]),
    c2: parseHex(colors.color2, [84, 36, 216]),
  };
}

type Fill = {
  paint: (ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette) => void;
  /** Average background luminance → picks readable text. */
  light: (p: Palette) => boolean;
};

const FILLS: Record<PdfCoverStyle, Fill> = {
  brand: {
    paint(ctx, w, h, p) {
      const dark = mix(p.c2, [10, 8, 24], 0.55);
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, rgb(dark));
      g.addColorStop(0.5, rgb(p.c1));
      g.addColorStop(1, rgb(p.c2));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.beginPath();
      ctx.arc(w * 0.85, h * 0.18, w * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(w * 0.1, h * 0.85, w * 0.28, 0, Math.PI * 2);
      ctx.fill();
    },
    light: (p) => luminance(mix(p.c1, p.c2, 0.5)) > 0.55,
  },
  minimal: {
    paint(ctx, w, h, p) {
      ctx.fillStyle = "#f7f5f2";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = rgb(p.c1);
      ctx.lineWidth = Math.max(2, w * 0.006);
      ctx.strokeRect(w * 0.08, h * 0.08, w * 0.84, h * 0.84);
      ctx.strokeStyle = rgb(p.c2, 0.45);
      ctx.lineWidth = 1;
      ctx.strokeRect(w * 0.1, h * 0.1, w * 0.8, h * 0.8);
    },
    light: () => true,
  },
  dusk: {
    paint(ctx, w, h, p) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, rgb(mix(p.c2, [8, 9, 18], 0.8)));
      g.addColorStop(0.55, rgb(mix(p.c2, [8, 9, 18], 0.45)));
      g.addColorStop(1, rgb(p.c1));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 5; i += 1) {
        ctx.fillStyle = `rgba(255,255,255,${0.03 + i * 0.015})`;
        ctx.fillRect(0, h * (0.55 + i * 0.08), w, h * 0.04);
      }
    },
    light: () => false,
  },
  paper: {
    paint(ctx, w, h, p) {
      ctx.fillStyle = "#efe8dc";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "rgba(90,70,40,0.04)";
      for (let i = 0; i < 40; i += 1) {
        ctx.fillRect((i * 97) % w, (i * 53) % h, 2, 2);
      }
      ctx.fillStyle = rgb(p.c1);
      ctx.fillRect(0, 0, w * 0.035, h);
      ctx.fillStyle = rgb(p.c2);
      ctx.fillRect(w * 0.035, 0, w * 0.012, h);
    },
    light: () => true,
  },
  ink: {
    paint(ctx, w, h, p) {
      ctx.fillStyle = "#111111";
      ctx.fillRect(0, 0, w, h);
      const g = ctx.createLinearGradient(0, h * 0.72, w, h);
      g.addColorStop(0, rgb(p.c1));
      g.addColorStop(1, rgb(p.c2));
      ctx.fillStyle = g;
      ctx.fillRect(0, h * 0.72, w, h * 0.28);
      ctx.fillStyle = "rgba(255,255,255,0.06)";
      ctx.fillRect(w * 0.65, 0, w * 0.35, h * 0.72);
    },
    light: () => false,
  },
};

/** Which logo variant reads better on this cover. */
export function coverWantsDarkLogo(
  style: PdfCoverStyle,
  colors: CoverColors,
): boolean {
  return FILLS[style].light(readPalette(colors));
}

/**
 * Renders one full cover page as JPEG data URL (fits pageW×pageH in PDF points).
 */
export async function renderGeneratedCover(
  opts: GeneratedCoverOpts,
): Promise<string | null> {
  const { kind, style, title, icon, pageW, pageH, logo, colors } = opts;
  const dpr = 2;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(pageW * dpr);
  canvas.height = Math.round(pageH * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(dpr, dpr);

  const palette = readPalette(colors);
  const fill = FILLS[style];
  fill.paint(ctx, pageW, pageH, palette);

  const onLight = fill.light(palette);
  const ink = onLight ? "#1f1f1f" : "#ffffff";
  const muted = onLight ? "#5f5f5f" : "rgba(255,255,255,0.78)";
  const pad = pageW * 0.1;

  if (logo) {
    const logoSize = Math.min(56, pageW * 0.1);
    ctx.drawImage(logo, pad, pad, logoSize, logoSize);
  }

  if (kind === "front") {
    const midY = pageH * 0.42;
    if (icon.trim()) {
      ctx.font = `${Math.round(pageW * 0.08)}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(icon.trim(), pad, midY - pageH * 0.08);
    }
    ctx.fillStyle = ink;
    ctx.font = `700 ${Math.round(pageW * 0.065)}px Inter, ui-sans-serif, sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    wrapText(
      ctx,
      title.trim() || "Untitled",
      pad,
      midY,
      pageW - pad * 2,
      Math.round(pageW * 0.065) * 1.2,
      4,
    );

    ctx.fillStyle = muted;
    ctx.font = `400 ${Math.round(pageW * 0.028)}px Inter, ui-sans-serif, sans-serif`;
    ctx.fillText(
      "Noota — your offline workspace",
      pad,
      pageH - pad - pageH * 0.06,
    );
  } else {
    ctx.fillStyle = ink;
    ctx.font = `600 ${Math.round(pageW * 0.045)}px Inter, ui-sans-serif, sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("Thank you", pad, pageH * 0.4);

    ctx.fillStyle = muted;
    ctx.font = `400 ${Math.round(pageW * 0.028)}px Inter, ui-sans-serif, sans-serif`;
    ctx.fillText("Noota — your offline workspace", pad, pageH * 0.48);
    ctx.fillText("rkurnwn.dev", pad, pageH * 0.54);

    if (title.trim()) {
      ctx.font = `400 ${Math.round(pageW * 0.022)}px Inter, ui-sans-serif, sans-serif`;
      ctx.fillStyle = muted;
      ctx.fillText(title.trim(), pad, pageH - pad - pageH * 0.04);
    }
  }

  return canvas.toDataURL("image/jpeg", 0.88);
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxW: number,
  lineH: number,
  maxLines: number,
) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const trial = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(trial).width > maxW && cur) {
      lines.push(cur);
      cur = word;
      if (lines.length >= maxLines) break;
    } else {
      cur = trial;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  lines.forEach((line, i) => {
    ctx.fillText(line, x, y + i * lineH);
  });
}
