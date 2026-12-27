import { type ReactNode, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import Popover from "../core/Popover";
import type { Icon } from "../core/ui";
import MenuRow, { walkRows } from "./MenuRow";
import "./picker.css";

export interface Choice {
  id: string;
  label: string;
  hint?: string;
  icon?: Icon;
  tone?: string;
}

interface PickerProps {
  icon: Icon;
  label: string;
  shown: string;
  tone?: string;
  value?: string;
  choices: Choice[];
  pick: (id: string) => unknown;
  extra?: (close: () => void) => ReactNode;
}

export default function Picker({ icon: Glyph, label, shown, tone = "", value, choices, pick, extra }: PickerProps) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const first = choices.some((c) => c.id === value) ? value : choices[0]?.id;
  return (
    <>
      <button type="button" className={`picker ${tone}`} aria-label={`${label}: ${shown}`} title={label} aria-haspopup="dialog" aria-expanded={open} data-row onClick={() => setOpen(!open)}>
        <Glyph size={15} aria-hidden />
        <span dir="auto">{shown}</span>
        <ChevronDown size={14} className="menu-turn" aria-hidden />
      </button>
      {open && (
        <Popover label={label} className="picker-list" transient tucked onClose={close} onKeyDown={walkRows}>
          {choices.map((choice) => (
            <MenuRow
              key={choice.id}
              icon={choice.icon ?? Glyph}
              label={<bdi>{choice.label}</bdi>}
              value={value === choice.id ? <Check size={15} aria-hidden /> : choice.hint}
              className={choice.tone}
              aria-pressed={value === undefined ? undefined : value === choice.id}
              data-first={choice.id === first || undefined}
              onClick={() => {
                close();
                void pick(choice.id);
              }}
            />
          ))}
          {extra?.(close)}
        </Popover>
      )}
    </>
  );
}
