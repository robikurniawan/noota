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
      setTest({ kind: "ok", text: "Key tersimpan di Keychain." });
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
    setTest({ kind: "busy", text: "Menguji…" });
    try {
      await aiTest(settings);
      setTest({ kind: "ok", text: "Berhasil terhubung." });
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
        <span>Aktifkan AI</span>
        <input
          type="checkbox"
          checked={settings.enabled}
          onChange={(e) => update({ ...settings, enabled: e.target.checked })}
        />
      </label>
      <p className="ai-note">
        Mati secara default. Saat dipakai, hanya teks yang kamu pilih (atau
        halaman yang kamu minta diringkas) dikirim ke penyedia di bawah.
        Dengan Ollama, tidak ada yang keluar dari Mac.
      </p>

      <label className="toggle-row">
        <span>Nama &amp; caption otomatis untuk gambar</span>
        <input
          type="checkbox"
          checked={settings.autoImageMeta}
          onChange={(e) =>
            update({ ...settings, autoImageMeta: e.target.checked })
          }
        />
      </label>
      <p className="ai-note">
        Gambar yang diunggah ke Files dikirim ke penyedia untuk dibaca. Perlu
        model yang bisa membaca gambar (vision), mis. grok-4, gpt-4o, Claude,
        Gemini.
      </p>

      <div className="menu-title">Penyedia</div>
      <div className="ai-fields">
        <label>
          Sumber AI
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
            API key {hasKey ? "· tersimpan" : ""}
            <div className="ai-key-row">
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder={hasKey ? "••••••••  (ganti key)" : "Tempel API key"}
                value={keyDraft}
                onChange={(e) => setKeyDraft(e.target.value)}
              />
              <button
                type="button"
                disabled={!keyDraft.trim()}
                onClick={() => void saveKey()}
              >
                Simpan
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
                Hapus key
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
          Alamat server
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
          Tes koneksi
        </button>
        {test.text ? (
          <span className={`ai-test ai-test-${test.kind}`}>{test.text}</span>
        ) : null}
      </div>
    </>
  );
}
