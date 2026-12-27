import { Moon, Sun, Sunset } from "lucide-react";
import { LOOKS, type Look, useLook } from "../core/theme";
import type { Icon } from "../core/ui";

const NAMES: Record<Look, { name: string; icon: Icon }> = {
  dark: { name: "Dark", icon: Moon },
  mid: { name: "Mid", icon: Sunset },
  light: { name: "Bright", icon: Sun },
};

export default function LookPicker() {
  const [look, setLook] = useLook();
  return (
    <div className="looks" role="group" aria-label="Look">
      {LOOKS.map((id) => {
        const { name, icon: Glyph } = NAMES[id];
        return (
          <button key={id} type="button" aria-pressed={look === id} title={`${name} look`} onClick={() => setLook(id)}>
            <Glyph size={14} aria-hidden />
            <span>{name}</span>
          </button>
        );
      })}
    </div>
  );
}
