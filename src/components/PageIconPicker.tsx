import { useEffect, useRef, useState } from "react";

const QUICK = ["📄", "📝", "📋", "💡", "🏠", "🎯", "📌", "✅", "🚀", "📁", "🧠", "⭐"];

type Props = {
  icon: string;
  onChange: (icon: string) => void;
};

export function PageIconPicker({ icon, onChange }: Props) {
  const [open, setOpen] = useState(false);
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
          <div className="icon-picker-grid">
            {QUICK.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className={emoji === icon ? "active" : ""}
                onClick={() => {
                  onChange(emoji);
                  setOpen(false);
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
          <input
            className="icon-custom"
            placeholder="Paste emoji…"
            maxLength={8}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              const v = (e.currentTarget.value || "").trim();
              if (v) {
                onChange(v);
                setOpen(false);
              }
            }}
          />
        </div>
      ) : null}
    </div>
  );
}