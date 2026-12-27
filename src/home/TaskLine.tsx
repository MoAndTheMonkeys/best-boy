import { MessageSquare } from "lucide-react";
import { projectColor } from "../core/colors";
import { type CardView, backText, dueTone, isRtl, makeEvent, plural, urgency } from "../core/model";
import { Check } from "../core/ui";
import type { Emit } from "../core/useDesk";
import { dayLabel, isWaiting } from "../run/agenda";
import Answers, { answersOf } from "./Answers";
import Mark from "./Mark";
import "./task-line.css";

interface TaskLineProps {
  c: CardView;
  now: Date;
  written: Date;
  emit: Emit;
  open: (card: string) => void;
  about?: string;
  time?: string;
  project?: boolean;
}

function statusOf(c: CardView, now: Date, written: Date): { text: string; tone: string } | null {
  if (c.done) return null;
  const back = backText(c, now);
  if (back) return { text: back, tone: "" };
  const level = urgency(c, now, written);
  const day = dayLabel(c, now, written);
  if (level === "overdue") return { text: /^(overdue|late)/i.test(day) ? day : `Overdue, ${day}`, tone: "red" };
  if (day) return { text: day, tone: dueTone(level) };
  return isWaiting(c) ? { text: "Waiting", tone: "amber" } : null;
}

export default function TaskLine({ c, now, written, emit, open, about, time, project = false }: TaskLineProps) {
  const status = statusOf(c, now, written);
  const answers = answersOf(c);
  return (
    <li className={`line ${c.done ? "is-done" : ""}`} data-card={c.id} data-priority={c.priority} onClick={() => open(c.id)}>
      <span className="line-tick" onClick={(e) => e.stopPropagation()}>
        <Check label={`Done: ${c.title}`} checked={c.done} disabled={c.rights === "read"} onChange={() => void emit(makeEvent(c, c.done ? "undone" : "done"))} />
      </span>
      <Mark c={c} />
      <div className="line-text">
        <button type="button" className="line-title" dir={isRtl(c.title) ? "rtl" : "auto"}>
          {c.title}
        </button>
        {about && !c.done && (
          <p className="line-about" dir="auto">
            {about}
          </p>
        )}
        {answers.length > 0 && <Answers c={c} onAnswer={(text) => void emit(makeEvent(c, "answer", text))} />}
      </div>
      <div className="line-side">
        {c.notes.length > 0 && (
          <span className="line-notes" role="img" aria-label={plural(c.notes.length, "comment")} title={plural(c.notes.length, "comment")}>
            <MessageSquare size={12} aria-hidden /> {c.notes.length}
          </span>
        )}
        {project && c.project && (
          <span className={`proj-tag c-${projectColor(c.project)}`}>
            <i className="dot" />
            <span dir="auto">{c.project}</span>
          </span>
        )}
        {(time || status) && <span className={`line-when ${status?.tone ?? ""}`}>{time ?? status?.text}</span>}
      </div>
    </li>
  );
}
