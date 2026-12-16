import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";

export type AiProviderId =
  | "grok"
  | "deepseek"
  | "openai"
  | "claude"
  | "gemini"
  | "openrouter"
  | "groq"
  | "ollama"
  | "custom";

export type AiProviderPreset = {
  id: AiProviderId;
  label: string;
  baseUrl: string;
  model: string;
  needsKey: boolean;
  /** Short hint shown under the key field. */
  keyHint?: string;
};

export const AI_PROVIDERS: AiProviderPreset[] = [
  {
    id: "grok",
    label: "Grok (xAI)",
    baseUrl: "https://api.x.ai/v1",
    model: "grok-4",
    needsKey: true,
    keyHint: "console.x.ai",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
    needsKey: true,
    keyHint: "platform.deepseek.com",
  },
  {
    id: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    needsKey: true,
    keyHint: "platform.openai.com",
  },
  {
    id: "claude",
    label: "Claude (Anthropic)",
    baseUrl: "https://api.anthropic.com/v1",
    model: "claude-sonnet-4-5",
    needsKey: true,
    keyHint: "console.anthropic.com",
  },
  {
    id: "gemini",
    label: "Gemini (Google)",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.0-flash",
    needsKey: true,
    keyHint: "aistudio.google.com",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "openai/gpt-4o-mini",
    needsKey: true,
    keyHint: "openrouter.ai/keys",
  },
  {
    id: "groq",
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    model: "llama-3.3-70b-versatile",
    needsKey: true,
    keyHint: "console.groq.com",
  },
  {
    id: "ollama",
    label: "Ollama (on this Mac)",
    baseUrl: "http://localhost:11434/v1",
    model: "llama3.2",
    needsKey: false,
    keyHint: "No key needed. Start Ollama first.",
  },
  {
    id: "custom",
    label: "Other (OpenAI-compatible)",
    baseUrl: "",
    model: "",
    needsKey: true,
  },
];

export type AiSettings = {
  enabled: boolean;
  provider: AiProviderId;
  /** Per-provider overrides. */
  models: Partial<Record<AiProviderId, string>>;
  baseUrls: Partial<Record<AiProviderId, string>>;
  /** Name + caption uploaded images automatically (needs a vision model). */
  autoImageMeta: boolean;
};

const KEY = "noota.aiSettings";
const EVENT = "noota-ai-settings";
const STATUS_EVENT = "noota-ai-status";

const DEFAULTS: AiSettings = {
  enabled: false,
  provider: "deepseek",
  models: {},
  baseUrls: {},
  autoImageMeta: true,
};

export function presetFor(id: AiProviderId): AiProviderPreset {
  return AI_PROVIDERS.find((p) => p.id === id) || AI_PROVIDERS[0];
}

export function loadAiSettings(): AiSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULTS);
    const parsed = JSON.parse(raw) as Partial<AiSettings>;
    const provider = AI_PROVIDERS.some((p) => p.id === parsed.provider)
      ? (parsed.provider as AiProviderId)
      : DEFAULTS.provider;
    return {
      enabled: !!parsed.enabled,
      provider,
      models: parsed.models || {},
      baseUrls: parsed.baseUrls || {},
      autoImageMeta: parsed.autoImageMeta !== false,
    };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

export function saveAiSettings(next: AiSettings): void {
  localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function useAiSettings(): AiSettings {
  const [settings, setSettings] = useState<AiSettings>(() => loadAiSettings());
  useEffect(() => {
    const on = () => setSettings(loadAiSettings());
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return settings;
}

export function resolveConfig(settings: AiSettings) {
  const preset = presetFor(settings.provider);
  return {
    provider: preset.id,
    needsKey: preset.needsKey,
    baseUrl: (settings.baseUrls[preset.id] ?? preset.baseUrl).trim(),
    model: (settings.models[preset.id] ?? preset.model).trim(),
  };
}

export const aiSaveKey = (provider: AiProviderId, key: string) =>
  invoke<void>("ai_save_key", { provider, key });
export const aiHasKey = (provider: AiProviderId) =>
  invoke<boolean>("ai_has_key", { provider });
export const aiRemoveKey = (provider: AiProviderId) =>
  invoke<void>("ai_remove_key", { provider });

type Message = {
  role: "system" | "user" | "assistant";
  content: string | Record<string, unknown>[];
};

export async function aiChat(messages: Message[]): Promise<string> {
  const settings = loadAiSettings();
  if (!settings.enabled) throw new Error("AI is off (⋯ → AI assistant).");
  const cfg = resolveConfig(settings);
  if (!cfg.model) throw new Error("Model name is empty (⋯ → AI assistant).");
  return invoke<string>("ai_chat", {
    provider: cfg.provider,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    messages,
    needsKey: cfg.needsKey,
  });
}

/** Test with the given (unsaved-or-saved) config. */
export async function aiTest(settings: AiSettings): Promise<string> {
  const cfg = resolveConfig(settings);
  return invoke<string>("ai_chat", {
    provider: cfg.provider,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    needsKey: cfg.needsKey,
    messages: [{ role: "user", content: "Balas satu kata saja: siap" }],
  });
}

export type AiStatus = { kind: "saving" | "saved" | "error"; text: string };

export function announceAi(status: AiStatus): void {
  window.dispatchEvent(new CustomEvent(STATUS_EVENT, { detail: status }));
}

export function onAiStatus(fn: (s: AiStatus) => void): () => void {
  const h = (e: Event) => fn((e as CustomEvent<AiStatus>).detail);
  window.addEventListener(STATUS_EVENT, h);
  return () => window.removeEventListener(STATUS_EVENT, h);
}

export type TextAction =
  | "fix"
  | "shorter"
  | "formal"
  | "friendly"
  | "to-en"
  | "to-id"
  | "summarize";

export const TEXT_ACTIONS: { id: TextAction; label: string }[] = [
  { id: "fix", label: "Fix writing" },
  { id: "shorter", label: "Make shorter" },
  { id: "formal", label: "More formal" },
  { id: "friendly", label: "More casual" },
  { id: "summarize", label: "Summarize" },
  { id: "to-en", label: "Translate to English" },
  { id: "to-id", label: "Translate to Indonesian" },
];

const ACTION_PROMPT: Record<TextAction, string> = {
  fix: "Fix spelling, grammar and clarity of the following text. Keep its language and meaning.",
  shorter: "Make the following text shorter without losing key points. Keep its language.",
  formal: "Rewrite the following text in a more formal tone. Keep its language and meaning.",
  friendly: "Rewrite the following text in a more casual, friendly tone. Keep its language and meaning.",
  summarize: "Summarize the following text as short bullet points. Keep its language.",
  "to-en": "Translate the following text to English.",
  "to-id": "Translate the following text to Indonesian.",
};

const SYSTEM =
  "You are a writing assistant inside a notes app. Reply ONLY with the final text: no preamble, no explanation, no wrapping quotes.";

export async function runTextAction(
  action: TextAction,
  text: string,
): Promise<string> {
  return aiChat([
    { role: "system", content: SYSTEM },
    { role: "user", content: `${ACTION_PROMPT[action]}\n\n${text}` },
  ]);
}

export async function summarizePage(title: string, text: string): Promise<string> {
  return aiChat([
    { role: "system", content: SYSTEM },
    {
      role: "user",
      content: `Summarize the following note page in 3–6 short bullet points (start each with "- "). Keep its original language.\n\nTitle: ${title}\n\n${text}`,
    },
  ]);
}

export async function continueWriting(
  title: string,
  text: string,
): Promise<string> {
  return aiChat([
    { role: "system", content: SYSTEM },
    {
      role: "user",
      content: `Continue the following note with 1–2 natural paragraphs that match its content and style. Do not repeat existing text.\n\nTitle: ${title}\n\n${text}`,
    },
  ]);
}

// ---------------------------------------------------------------- images

async function imageToDataUrl(src: string, maxSide = 896): Promise<string> {
  const blob = await (await fetch(src)).blob();
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bmp.width * k));
  canvas.height = Math.max(1, Math.round(bmp.height * k));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not process the image.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.8);
}

export type ImageMeta = { name: string; caption: string };

/** Ask a vision-capable model for a short file name and caption. */
export async function describeImage(
  src: string,
  currentName?: string,
): Promise<ImageMeta> {
  const dataUrl = await imageToDataUrl(src);
  const raw = await aiChat([
    {
      role: "system",
      content:
        'You name and caption images inside a notes app. Reply ONLY with JSON: {"name":"...","caption":"..."}. "name": 2–6 lowercase words, no extension, no special characters except spaces or hyphens. "caption": one short sentence describing the image. Use English.',
    },
    {
      role: "user",
      content: [
        {
          type: "text",
          text: `Current file name: ${currentName || "(none)"}. Give a name and caption that match the image.`,
        },
        { type: "image_url", image_url: { url: dataUrl } },
      ],
    },
  ]);
  const json = raw.match(/\{[\s\S]*\}/)?.[0];
  if (!json) throw new Error("The AI did not reply in the expected format.");
  const parsed = JSON.parse(json) as Partial<ImageMeta>;
  const name = String(parsed.name || "")
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const caption = String(parsed.caption || "").trim();
  if (!name && !caption) throw new Error("The AI returned no name or caption.");
  return { name, caption };
}
