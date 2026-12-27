import { Check, CircleAlert, Info, TriangleAlert } from "lucide-react";
import type { Icon } from "./ui";

const STATES: Record<string, { word: string; icon: Icon }> = {
  ok: { word: "Connected", icon: Check },
  warn: { word: "Needs a look", icon: TriangleAlert },
  bad: { word: "Down", icon: CircleAlert },
  off: { word: "Not read by the app", icon: Info },
};

export function StateMark({ state }: { state: string }) {
  const { word, icon: Glyph } = STATES[state] ?? { word: state, icon: Info };
  return (
    <span className={`state-mark s-${state}`} role="img" aria-label={word} title={word}>
      <Glyph size={14} aria-hidden />
    </span>
  );
}
