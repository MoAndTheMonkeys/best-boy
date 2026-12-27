import { memo } from "react";
import { MessageSquare } from "lucide-react";
import { explainer, isRtl, makeEvent, plural } from "../core/model";
import { Check } from "../core/ui";
import type { Emit } from "../core/useDesk";
import Answers, { answersOf } from "../home/Answers";
import Mark, { markOf } from "../home/Mark";
import { isWaiting } from "../run/agenda";
import type { Side } from "./layout";
import type { TaskSpec } from "./nodes";

interface TaskNodeProps {
  task: TaskSpec;
  x: number;
  y: number;
  w: number;
  side: Side;
  emit: Emit;
  open: (id: string) => void;
}

function describe({ card, urgent, due, time, project }: TaskSpec): string {
  const date = due && (urgent === "overdue" ? `Overdue, ${due}` : `Due ${[due, time].filter(Boolean).join(" ")}`);
  const notes = card.notes.length > 0 && plural(card.notes.length, "comment");
  return [card.title, project, markOf(card).word, date, notes, isWaiting(card) && "Waiting on others", card.done && "Done"].filter(Boolean).join(". ");
}

export const TaskNode = memo(function TaskNode({ task, x, y, w, side, emit, open }: TaskNodeProps) {
  const { card, urgent, due, time, h } = task;
  const priority = card.priority ?? "Normal";
  const marked = priority !== "Normal" || !["is-task", "is-reminder"].includes(markOf(card).tone);
  return (
    <li
      className={["mind-box task", urgent && `is-${urgent}`, card.done && "is-done"].filter(Boolean).join(" ")}
      style={{ transform: `translate(${x}px, ${y}px)`, width: w, height: h }}
      data-box={card.id}
      data-node={card.id}
      data-priority={priority}
      data-side={side}
      onClick={() => open(card.id)}
    >
      <div className="task-line">
        <span className="task-check" onClick={(e) => e.stopPropagation()}>
          <Check label={`Done: ${card.title}`} checked={card.done} disabled={card.rights === "read"} onChange={() => void emit(makeEvent(card, card.done ? "undone" : "done"))} />
        </span>
        {marked && <Mark c={card} />}
        {task.project && <i className={`dot c-${task.color}`} title={task.project} />}
        <button type="button" className="mind-title" dir={isRtl(card.title) ? "rtl" : "ltr"} aria-label={describe(task)} title={[card.title, explainer(card)].filter(Boolean).join("\n")}>
          {card.title}
        </button>
        {due && <span className="task-due">{time || due}</span>}
        {card.notes.length > 0 && (
          <span className="task-notes" title={plural(card.notes.length, "comment")}>
            <MessageSquare aria-hidden /> {card.notes.length}
          </span>
        )}
      </div>
      {answersOf(card).length > 0 && <Answers c={card} onAnswer={(answer) => void emit(makeEvent(card, "answer", answer))} />}
    </li>
  );
});
