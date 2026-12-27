import { type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronsUpDown, Star, X } from "lucide-react";
import { call } from "../core/backend";
import { IconButton, Search } from "../core/ui";
import { modelName, models, searchModels } from "./models";
import "./picker.css";

interface PickerProps {
  label: string;
  disabled?: boolean;
  value: string;
  inherit: string;
  options?: typeof models;
  onSelect: (id: string) => void;
  effort?: string;
  onEffort?: (effort: string) => void;
}

const EFFORTS = ["", "low", "medium", "high"];
const STATUS: Record<string, string> = { ok: "Connected", bad: "Unavailable" };
const effortName = (level: string) => (level ? level[0].toUpperCase() + level.slice(1) : "Default");
const savedStars = () => new Set(models.filter((m) => localStorage.getItem("favorite." + m.id) === "1").map((m) => m.id));

export default function ModelPicker(props: PickerProps) {
  const { label, disabled, value, inherit, effort, onEffort } = props;
  const [anchor, setAnchor] = useState<DOMRect>();
  const name = value ? modelName(value) : inherit;
  return (
    <>
      <button
        type="button"
        className="model-trigger"
        disabled={disabled}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={!!anchor}
        title={name}
        onClick={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
      >
        <span>{name}</span>
        {onEffort && effort && <small>{effortName(effort)}</small>}
        <ChevronsUpDown size={12} aria-hidden />
      </button>
      {anchor && !disabled && <PickerDialog {...props} anchor={anchor} dismiss={() => setAnchor(undefined)} />}
    </>
  );
}

function place(box: HTMLDialogElement, anchor: DOMRect) {
  const { width, height } = box.getBoundingClientRect();
  const top = anchor.top > height + 12 ? anchor.top - height - 6 : anchor.bottom + 6;
  box.style.left = Math.max(8, Math.min(anchor.left, innerWidth - width - 8)) + "px";
  box.style.top = Math.max(8, Math.min(top, innerHeight - height - 8)) + "px";
}

function PickerDialog({ label, options = models, value, inherit, onSelect, effort, onEffort, anchor, dismiss }: PickerProps & { anchor: DOMRect; dismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [states, setStates] = useState<Record<string, string>>({});
  const [stars, setStars] = useState(savedStars);
  const [group, setGroup] = useState("All models");
  const [search, setSearch] = useState("");
  const [cursor, setCursor] = useState(0);

  useEffect(() => {
    void call<Record<string, string>>("provider_states").then(setStates, () => setStates({}));
  }, []);
  useLayoutEffect(() => {
    const box = dialog.current!;
    box.showModal();
    place(box, anchor);
    input.current?.focus();
    return () => box.close();
  }, [anchor]);

  const drivers = new Map(options.map((m) => [m.provider, m.driver]));
  const groups = ["All models", "Favorites", ...drivers.keys()];
  const inGroup = options.filter((m) => group === "All models" || group === m.provider || (group === "Favorites" && stars.has(m.id)));
  const rows = searchModels(inGroup, search, stars);
  const active = Math.min(cursor, rows.length - 1);

  const find = (text: string) => {
    setSearch(text);
    setCursor(0);
  };
  const select = (id: string) => {
    dismiss();
    onSelect(id);
  };
  const toggleStar = (id: string) => {
    const next = new Set(stars);
    if (next.delete(id)) localStorage.removeItem("favorite." + id);
    else {
      next.add(id);
      localStorage.setItem("favorite." + id, "1");
    }
    setStars(next);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing || !rows.length) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step && e.key !== "Enter") return;
    e.preventDefault();
    if (step) setCursor((active + step + rows.length) % rows.length);
    else select(rows[active].id);
  };

  return (
    <dialog
      ref={dialog}
      role="dialog"
      aria-modal="true"
      className="model-picker"
      aria-label={label}
      onCancel={dismiss}
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      <div className="picker-search">
        <div onKeyDown={onKeyDown}>
          <Search ref={input} placeholder="Search models" value={search} onChange={find} />
        </div>
        <IconButton icon={X} label="Close model picker" onClick={dismiss} />
      </div>
      <div className="picker-body">
        <nav aria-label="Providers">
          {groups.map((g) => {
            const driver = drivers.get(g);
            const state = (driver && states[driver]) ?? "";
            const text = STATUS[state] ?? "Not checked";
            return (
              <button
                key={g}
                aria-pressed={group === g}
                aria-label={g}
                onClick={() => {
                  setGroup(g);
                  find("");
                  input.current?.focus();
                }}
              >
                {g}
                {driver && <span className={`picker-status s-${state || "off"}`} title={text} aria-label={text} role="img" />}
              </button>
            );
          })}
        </nav>
        <div className="picker-models">
          {rows.map((m, i) => (
            <div key={m.id} onPointerMove={() => setCursor(i)} data-cursor={active === i || undefined}>
              <button onClick={() => select(m.id)} aria-pressed={value === m.id} aria-label={m.name}>
                <span>{m.name}</span>
                {states[m.driver] === "bad" && <small>Unavailable</small>}
                {value === m.id && <Check size={14} aria-hidden />}
              </button>
              <button className="picker-star" aria-label={"Favorite " + m.name} aria-pressed={stars.has(m.id)} onClick={() => toggleStar(m.id)}>
                <Star size={14} fill={stars.has(m.id) ? "currentColor" : "none"} aria-hidden />
              </button>
            </div>
          ))}
          {!rows.length && <p>{group === "Favorites" && !search ? "Star a model to see it here." : "No matching models"}</p>}
        </div>
      </div>
      {onEffort && (
        <div className="picker-effort" role="group" aria-label="Reasoning effort">
          <span>Effort</span>
          <div className="segments">
            {EFFORTS.map((level) => (
              <button key={level} onClick={() => onEffort(level)} aria-pressed={level === effort}>
                {effortName(level)}
              </button>
            ))}
          </div>
        </div>
      )}
      <footer>
        <button onClick={() => select("")} aria-pressed={!value}>
          {inherit}
        </button>
      </footer>
    </dialog>
  );
}
