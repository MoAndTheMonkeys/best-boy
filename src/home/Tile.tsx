import { memo } from "react";
import { Flag, MessageSquare, UserRound } from "lucide-react";
import { projectColor } from "../core/colors";
import { type CardView, dueTone, explainer, flag, isRtl, makeEvent, type urgency, clock, plural } from "../core/model";
import { Check } from "../core/ui";
import type { Emit } from "../core/useDesk";
import Answers, { answersOf } from "./Answers";

interface TileProps {
  c: CardView;
  level: ReturnType<typeof urgency>;
  back: string | null;
  dragged: boolean;
  emit: Emit;
  open: (card: string) => void;
}

const LOUD = ["red", "today"];

function Tile({ c, level, back, dragged, emit, open }: TileProps) {
  const state = flag(c, level);
  const time = !state && c.due?.includes("T") ? clock(new Date(c.due)) : null;
  const about = explainer(c);
  const status = state ?? (time ? { text: time, tone: dueTone(level) } : null);
  const rtl = isRtl(c.title);
  const notes = plural(c.notes.length, "comment");
  return (
    <div
      className={["tile", c.done && "is-done", level && `is-${level}`, dragged && "is-dragged"].filter(Boolean).join(" ")}
      data-card={c.id}
      data-priority={c.priority}
      data-fixed={c.rights === "read" || undefined}
      onClick={() => open(c.id)}
      dir={rtl ? "rtl" : undefined}
    >
      <div className="tile-top">
        <span className="tile-check" onClick={(e) => e.stopPropagation()}>
          <Check label={`Done: ${c.title}`} checked={c.done} disabled={c.rights === "read"} onChange={() => void emit(makeEvent(c, c.done ? "undone" : "done"))} />
        </span>
        <button type="button" className="tile-title" dir={rtl ? "rtl" : "auto"} title={c.title}>
          {c.title}
        </button>
      </div>
      {about && !c.done && (
        <p className="tile-about" dir={isRtl(about) ? "rtl" : "auto"}>
          {about}
        </p>
      )}
      <div className="tile-meta">
        {back && <span className="pill blue back">{back}</span>}
        {c.priority === "Red flag" && <Flag size={13} className="tile-flag" role="img" aria-label="Red flag" />}
        {(c.priority === "High" || c.priority === "Medium") && <span className={`tile-state ${c.priority === "High" ? "red" : "today"}`}>{c.priority}</span>}
        {status && !back && (
          <span className={LOUD.includes(status.tone) ? `pill ${level === "overdue" ? "overdue" : status.tone}` : `tile-state ${status.tone}`} title={status.text}>
            {status.text}
          </span>
        )}
        {c.proposed && <span className="pill new">New</span>}
        {c.project && (
          <span className={`proj-tag c-${projectColor(c.project)}`} title={c.project}>
            <i className="dot" />
            <span dir="auto">{c.project}</span>
          </span>
        )}
        {c.with && (
          <span className="tile-with" title={`With ${c.with}`}>
            <UserRound size={12} aria-hidden /> <bdi>{c.with}</bdi>
          </span>
        )}
        {c.notes.length > 0 && (
          <span className="tile-notes" role="img" aria-label={notes} title={notes}>
            <MessageSquare size={12} aria-hidden /> {c.notes.length}
          </span>
        )}
      </div>
      {answersOf(c).length > 0 && <Answers c={c} onAnswer={(text) => void emit(makeEvent(c, "answer", text))} />}
    </div>
  );
}

const sameCard = (a: CardView, b: CardView) => a === b || JSON.stringify(a) === JSON.stringify(b);

export default memo(
  Tile,
  (a, b) => a.level === b.level && a.back === b.back && a.dragged === b.dragged && a.emit === b.emit && a.open === b.open && sameCard(a.c, b.c),
);
