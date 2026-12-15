import { createReactStyleSpec, useBlockNoteEditor } from "@blocknote/react";

export const Font = createReactStyleSpec(
  {
    type: "font",
    propSchema: "string",
  },
  {
    render: (props) => (
      <span style={{ fontFamily: props.value }} ref={props.contentRef} />
    ),
  },
);

export const FONT_CHOICES = [
  { label: "Default", value: "" },
  { label: "Inter", value: "Inter, ui-sans-serif, sans-serif" },
  { label: "Serif", value: "Iowan Old Style, Palatino Linotype, Georgia, serif" },
  { label: "Mono", value: "SF Mono, ui-monospace, Menlo, Consolas, monospace" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Times", value: "Times New Roman, Times, serif" },
  { label: "Courier", value: "Courier New, Courier, monospace" },
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
] as const;

export function SetFontStyleButton() {
  const editor = useBlockNoteEditor();
  const active =
    (editor.getActiveStyles() as { font?: string }).font || "";

  return (
    <select
      className="bn-font-select"
      title="Font"
      value={active}
      onChange={(e) => {
        const v = e.target.value;
        editor.focus();
        if (!v) editor.removeStyles({ font: "" } as never);
        else editor.addStyles({ font: v } as never);
      }}
    >
      {FONT_CHOICES.map((f) => (
        <option key={f.label} value={f.value}>
          {f.label}
        </option>
      ))}
    </select>
  );
}
