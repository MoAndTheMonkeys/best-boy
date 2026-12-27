import { type RefObject, type TextareaHTMLAttributes, useEffect, useLayoutEffect, useRef } from "react";

const TALLEST = 160;

interface NoteTextProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange"> {
  label: string;
  value: string;
  onChange: (text: string) => void;
  onSave: () => void;
  onCancel?: () => void;
  focused?: boolean;
  area?: RefObject<HTMLTextAreaElement | null>;
}

export default function NoteText({ label, value, onChange, onSave, onCancel, focused = false, area, ...rest }: NoteTextProps) {
  const own = useRef<HTMLTextAreaElement>(null);
  const box = area ?? own;

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 2, TALLEST)}px`;
  }, [box, value]);

  useEffect(() => {
    const el = box.current;
    if (!focused || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [box, focused]);

  return (
    <textarea
      ref={box}
      rows={1}
      dir="auto"
      aria-label={label}
      className="note-text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          onSave();
        } else if (e.key === "Escape" && onCancel) {
          e.preventDefault();
          onCancel();
        }
      }}
      {...rest}
    />
  );
}
