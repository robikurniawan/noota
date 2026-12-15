import { useEffect, useMemo, useRef, useState } from "react";

const ALL_ICONS = [
  "📄", "📝", "📋", "📑", "📰", "📓", "📔", "📒", "📕", "📗", "📘", "📙", "📚",
  "💡", "🏠", "🏡", "🎯", "📌", "📍", "✅", "✔️", "☑️", "🚀", "📁", "📂", "🗂️",
  "🧠", "⭐", "🌟", "✨", "🔥", "💪", "🎓", "🏆", "🎖️", "🥇", "🥈", "🥉",
  "💼", "🖥️", "💻", "⌨️", "🖱️", "📱", "📞", "✉️", "📧", "📨", "📦", "📮",
  "🔧", "🛠️", "⚙️", "🔨", "🧪", "🔬", "🔭", "💊", "🩺", "🏥", "🏦", "🏢",
  "📊", "📈", "📉", "🧾", "🧮", "💳", "💰", "💵", "🪙", "🔒", "🔓", "🔑",
  "🗓️", "📅", "⏰", "⏱️", "⌛", "🧭", "🗺️", "🌍", "🌎", "🌏", "✈️", "🚗",
  "🍔", "☕", "🍵", "🍺", "🎂", "🍕", "🥗", "🌿", "🌱", "🌲", "🌳", "🌴",
  "🐶", "🐱", "🐭", "🐹", "🐰", "🦊", "🐻", "🐼", "🐨", "🐯", "🦁", "🐮",
  "😀", "😃", "😄", "😁", "😆", "😅", "😂", "🤣", "😊", "😇", "🙂", "😉",
  "😍", "🥰", "😘", "😜", "🤪", "🤨", "🧐", "😎", "🤩", "🥳", "😤", "🤯",
  "❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "🤍", "🤎", "💔", "❣️", "💕",
  "⚠️", "🚨", "🛑", "🚫", "❗", "❓", "💬", "💭", "🗯️", "🔔", "🔕", "📢",
  "🎵", "🎶", "🎧", "🎤", "🎬", "🎨", "🖼️", "📷", "📸", "🎮", "🕹️", "🧩",
  "⚽", "🏀", "🏈", "⚾", "🎾", "🏐", "🏉", "🥏", "🎱", "🏓", "🏸", "🥊",
  "🌸", "🌺", "🌻", "🌼", "🌷", "🌹", "🥀", "🌙", "☀️", "⭐", "🌈", "☁️",
];

type Props = {
  icon: string;
  onChange: (icon: string) => void;
};

export function PageIconPicker({ icon, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const zoneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (zoneRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) return ALL_ICONS;
    // Allow filtering by pasting emoji; otherwise show all + custom match
    return ALL_ICONS.filter((e) => e.includes(q));
  }, [query]);

  return (
    <div className="icon-zone" ref={zoneRef}>
      <button
        type="button"
        className="icon-btn"
        title="Change icon"
        onClick={() => setOpen((v) => !v)}
      >
        {icon || "📄"}
      </button>
      {open ? (
        <div className="icon-picker">
          <input
            className="icon-custom"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search or paste emoji…"
            maxLength={16}
            autoFocus
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              const v = (e.currentTarget.value || "").trim();
              if (v) {
                onChange(v);
                setOpen(false);
                setQuery("");
              }
            }}
          />
          <div className="icon-picker-grid">
            {(filtered.length ? filtered : ALL_ICONS).map((emoji) => (
              <button
                key={emoji}
                type="button"
                className={emoji === icon ? "active" : ""}
                onClick={() => {
                  onChange(emoji);
                  setOpen(false);
                  setQuery("");
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
