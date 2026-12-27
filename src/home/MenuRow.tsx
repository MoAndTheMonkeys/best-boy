import type { ButtonHTMLAttributes, KeyboardEvent, ReactNode } from "react";
import type { Icon } from "../core/ui";

interface MenuRowProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "value"> {
  icon: Icon;
  label: ReactNode;
  value?: ReactNode;
}

export default function MenuRow({ icon: Glyph, label, value, className = "", ...rest }: MenuRowProps) {
  return (
    <button type="button" className={`menu-row ${className}`} data-row {...rest}>
      <Glyph size={17} aria-hidden />
      <span className="menu-label">{label}</span>{" "}
      {value && (
        <span className="menu-value" dir="auto">
          {value}
        </span>
      )}
    </button>
  );
}

const STEPS: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };

export function walkRows(e: KeyboardEvent<HTMLElement>) {
  const step = STEPS[e.key];
  if (!step || e.metaKey || e.ctrlKey || e.altKey) return;
  const target = e.target as HTMLElement;
  if (!e.currentTarget.contains(target)) return;
  if (target.matches("textarea, input:not([type=checkbox])")) return;
  const rows = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-row]:not(:disabled)")];
  const here = rows.findIndex((row) => row.contains(target));
  const next = rows[here + step];
  if (!next) return;
  e.preventDefault();
  next.focus();
}
