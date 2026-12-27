import { type KeyboardEvent, type ReactNode, type RefObject, useEffect, useLayoutEffect, useState } from "react";
import { ArrowUp } from "lucide-react";
import { contacts } from "../core/backend";
import { COMMANDS } from "./commands";

interface Suggestion {
  key: string;
  label: string;
  sub?: string;
  insert: string;
}
interface Menu {
  label: "Commands" | "Contacts";
  items: Suggestion[];
  from: number;
  to: number;
}

interface ComposerProps {
  area: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  lastSent: () => string | undefined;
  busy: boolean;
  ready: boolean;
  height: number;
  children: ReactNode;
}

async function suggest(value: string, caret: number): Promise<Menu | null> {
  const typed = value.slice(0, caret);
  if (/^\/\S*$/.test(typed)) {
    const items = COMMANDS.filter((c) => c.cmd.startsWith(typed.toLowerCase())).map((c) => ({ key: c.cmd, label: `${c.cmd}  ${c.label}`, insert: c.text }));
    return { label: "Commands", items, from: 0, to: value.length };
  }
  const mention = typed.match(/@([^\s@]{1,30})$/);
  if (!mention) return null;
  const people = await contacts(mention[1]);
  const items = people.map((p) => ({ key: p.email, label: p.name, sub: p.name === p.email ? undefined : p.email, insert: p.name === p.email ? p.email + " " : `${p.name} <${p.email}> ` }));
  return { label: "Contacts", items, from: caret - mention[0].length, to: caret };
}

export default function Composer({ area, value, onChange, onSend, onStop, lastSent, busy, ready, height, children }: ComposerProps) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [cursor, setCursor] = useState(0);

  useEffect(() => {
    area.current?.focus();
  }, [area, ready]);

  useLayoutEffect(() => {
    const box = area.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${Math.min(box.scrollHeight, Math.max(80, height / 3))}px`;
  }, [area, value, height]);

  const edit = (next: string, caret: number) => {
    onChange(next);
    void suggest(next, caret).then(
      (found) => {
        if (area.current?.value !== next) return;
        setMenu(found?.items.length ? found : null);
        setCursor(0);
      },
      () => setMenu(null),
    );
  };

  const pick = (item: Suggestion) => {
    if (!menu) return;
    onChange(value.slice(0, menu.from) + item.insert + value.slice(menu.to));
    setMenu(null);
    requestAnimationFrame(() => {
      const box = area.current;
      box?.focus();
      box?.setSelectionRange(box.value.length, box.value.length);
    });
  };

  const menuKey = (key: string) => {
    if (!menu) return false;
    if (key === "ArrowDown" || key === "ArrowUp") setCursor((cursor + (key === "ArrowDown" ? 1 : -1) + menu.items.length) % menu.items.length);
    else if (key === "Enter" || key === "Tab") pick(menu.items[cursor]);
    else if (key === "Escape") setMenu(null);
    else return false;
    return true;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (menuKey(e.key)) {
      e.preventDefault();
      e.stopPropagation();
    } else if (e.key === "ArrowUp" && !value) {
      const last = lastSent();
      if (!last) return;
      e.preventDefault();
      onChange(last);
    } else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      setMenu(null);
      onSend();
    }
  };

  return (
    <div className="composer">
      {menu && (
        <ul className="menu" role="listbox" aria-label={menu.label}>
          {menu.items.map((item, i) => (
            <li
              key={item.key}
              role="option"
              aria-selected={i === cursor}
              onPointerDown={(e) => {
                e.preventDefault();
                pick(item);
              }}
            >
              <span dir="auto">{item.label}</span>
              {item.sub && <span className="sub">{item.sub}</span>}
            </li>
          ))}
        </ul>
      )}
      <textarea
        ref={area}
        value={value}
        rows={1}
        dir="auto"
        placeholder="Ask anything · / commands · @ person"
        onChange={(e) => edit(e.target.value, e.target.selectionStart)}
        onKeyDown={onKeyDown}
        aria-label="Message your assistant"
        title="Enter to send · Shift+Enter for a new line · ↑ for your last message"
      />
      <div className="composer-bar">
        {children}
        {busy ? (
          <button className="send" onClick={onStop} aria-label="Stop">
            <span className="stop-square" />
          </button>
        ) : (
          <button className="send" onClick={onSend} disabled={!ready || !value.trim()} aria-label="Send">
            <ArrowUp size={17} aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}
