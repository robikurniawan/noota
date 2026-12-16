import { useEffect, useState } from "react";
import {
  AI_PROVIDERS,
  aiHasKey,
  aiRemoveKey,
  aiSaveKey,
  aiTest,
  loadAiSettings,
  presetFor,
  resolveConfig,
  saveAiSettings,
  type AiProviderId,
  type AiSettings,
} from "../lib/ai";

type Props = {
  onBack: () => void;
};

type Test = { kind: "idle" | "busy" | "ok" | "error"; text: string };

export function AiSettingsPanel({ onBack }: Props) {
  const [settings, setSettings] = useState<AiSettings>(() => loadAiSettings());
  const [keyDraft, setKeyDraft] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const [test, setTest] = useState<Test>({ kind: "idle", text: "" });

  const preset = presetFor(settings.provider);
  const cfg = resolveConfig(settings);

  useEffect(() => {
    let alive = true;
    setKeyDraft("");
    setTest({ kind: "idle", text: "" });
    void aiHasKey(settings.provider)
      .then((ok) => alive && setHasKey(ok))
      .catch(() => alive && setHasKey(false));
    return () => {
      alive = false;
    };
  }, [settings.provider]);

  function update(next: AiSettings) {
    setSettings(next);
    saveAiSettings(next);
  }

  async function saveKey() {
    if (!keyDraft.trim()) return;
    try {
      await aiSaveKey(settings.provider, keyDraft);
      setKeyDraft("");
      setHasKey(true);
      setTest({ kind: "ok", text: "Key saved to Keychain." });
    } catch (err) {
      setTest({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    }
  }

  async function removeKey() {
    await aiRemoveKey(settings.provider).catch(() => undefined);
    setHasKey(false);
    setTest({ kind: "idle", text: "" });
  }

  async function runTest() {
    setTest({ kind: "busy", text: "Testing…" });
    try {
      await aiTest(settings);
      setTest({ kind: "ok", text: "Connected." });
    } catch (err) {
      setTest({
        kind: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return (
    <>
      <button type="button" className="back" onClick={onBack}>
        ‹ AI assistant
      </button>

      <label className="toggle-row">
        <span>Enable AI</span>
        <input
          type="checkbox"
          checked={settings.enabled}
          onChange={(e) => update({ ...settings, enabled: e.target.checked })}
        />
      </label>
      <p className="ai-note">
        Off by default. When used, only the text you select (or the page you
        ask to summarize) is sent to the provider below. With Ollama nothing
        leaves your Mac.
      </p>

      <label className="toggle-row">
        <span>Auto name &amp; caption for images</span>
        <input
          type="checkbox"
          checked={settings.autoImageMeta}
          onChange={(e) =>
            update({ ...settings, autoImageMeta: e.target.checked })
          }
        />
      </label>
      <p className="ai-note">
        Images uploaded to Files are sent to the provider to be read. Needs a
        vision-capable model, e.g. grok-4, gpt-4o, Claude or Gemini.
      </p>

      <div className="menu-title">Provider</div>
      <div className="ai-fields">
        <label>
          AI source
          <select
            value={settings.provider}
            onChange={(e) =>
              update({ ...settings, provider: e.target.value as AiProviderId })
            }
          >
            {AI_PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>

        {preset.needsKey ? (
          <label>
            API key {hasKey ? "· saved" : ""}
            <div className="ai-key-row">
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder={hasKey ? "••••••••  (replace key)" : "Paste API key"}
                value={keyDraft}
                onChange={(e) => setKeyDraft(e.target.value)}
              />
              <button
                type="button"
                disabled={!keyDraft.trim()}
                onClick={() => void saveKey()}
              >
                Save
              </button>
            </div>
            {preset.keyHint ? (
              <small className="ai-hint">{preset.keyHint}</small>
            ) : null}
            {hasKey ? (
              <button
                type="button"
                className="ai-link"
                onClick={() => void removeKey()}
              >
                Remove key
              </button>
            ) : null}
          </label>
        ) : (
          <p className="ai-note">{preset.keyHint}</p>
        )}

        <label>
          Model
          <input
            type="text"
            spellCheck={false}
            value={settings.models[preset.id] ?? preset.model}
            onChange={(e) =>
              update({
                ...settings,
                models: { ...settings.models, [preset.id]: e.target.value },
              })
            }
          />
        </label>

        <label>
          Server URL
          <input
            type="text"
            spellCheck={false}
            placeholder="https://…/v1"
            value={settings.baseUrls[preset.id] ?? preset.baseUrl}
            onChange={(e) =>
              update({
                ...settings,
                baseUrls: { ...settings.baseUrls, [preset.id]: e.target.value },
              })
            }
          />
        </label>
      </div>

      <div className="ai-test-row">
        <button
          type="button"
          onClick={() => void runTest()}
          disabled={
            test.kind === "busy" ||
            !cfg.baseUrl ||
            !cfg.model ||
            (preset.needsKey && !hasKey)
          }
        >
          Test connection
        </button>
        {test.text ? (
          <span className={`ai-test ai-test-${test.kind}`}>{test.text}</span>
        ) : null}
      </div>
    </>
  );
}
