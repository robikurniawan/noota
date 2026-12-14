import { createReactBlockSpec } from "@blocknote/react";

const TONES = {
  idea: { emoji: "💡", bg: "rgba(124, 72, 238, 0.14)", border: "#7c48ee" },
  info: { emoji: "ℹ️", bg: "rgba(84, 36, 216, 0.16)", border: "#5424d8" },
  warning: { emoji: "⚠️", bg: "#3a3018", border: "#a5843d" },
  success: { emoji: "✅", bg: "#1c3226", border: "#3f8f65" },
  danger: { emoji: "🚫", bg: "#3a1d1d", border: "#a54a4a" },
} as const;

export type CalloutTone = keyof typeof TONES;

export const callout = createReactBlockSpec(
  {
    type: "callout",
    propSchema: {
      tone: {
        default: "info" as CalloutTone,
        values: ["idea", "info", "warning", "success", "danger"] as const,
      },
    },
    content: "inline",
  },
  {
    render: (props) => {
      const tone = (props.block.props.tone || "info") as CalloutTone;
      const style = TONES[tone] ?? TONES.info;
      return (
        <div
          className="callout-block"
          style={{
            background: style.bg,
            borderColor: style.border,
          }}
        >
          <span className="callout-emoji" contentEditable={false}>
            {style.emoji}
          </span>
          <div className="callout-body" ref={props.contentRef} />
        </div>
      );
    },
  },
);