import type { ReactNode } from "react";
import { Check, ListTodo, Plus, RotateCw, StickyNote, X } from "lucide-react";
import { useHost } from "../core/host";
import { type Focus, notesPrompt, plural, timeLeft, unansweredNotes } from "../core/model";
import { IconButton, Search } from "../core/ui";
import RunButton from "./RunButton";
import type { DeskView, Show } from "./view";

export default function DeskHead({ title, desk, filter, show, aside }: DeskView & { title: string; show: Show; aside?: ReactNode }) {
  const { counts, focus, setFocus, showDone, setShowDone } = filter;
  const { ask, Draft } = useHost();
  const now = new Date();
  const noted = desk.cards.filter((c) => unansweredNotes(c).length > 0);
  const needs: { id: Focus; label: string; value: number; tone: string; sub?: string }[] = [
    { id: "overdue", label: "Overdue", value: counts.overdue, tone: "red" },
    { id: "today", label: "Due today", value: counts.today, tone: "amber", sub: counts.nextDue ? `next in ${timeLeft(counts.nextDue, now)}` : undefined },
    { id: "decision", label: "Decisions", value: counts.decisions, tone: "violet" },
    ...(Draft ? [{ id: "draft" as const, label: "Drafts to send", value: counts.drafts, tone: "blue" }] : []),
    { id: "call", label: "Calls", value: counts.calls, tone: "green" },
  ];
  return (
    <header className="desk-head">
      <div className="head-row">
        <h1>{title}</h1>
        <span className="sub">
          {now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}
        </span>
        <div className="head-tools">
          <Search placeholder="Search tasks" value={filter.query} onChange={filter.setQuery} hint="/" />
          <button
            className="chip"
            aria-pressed={showDone}
            title="Show completed tasks"
            onClick={() => {
              setFocus(null);
              setShowDone(!showDone);
            }}
          >
            <Check size={14} aria-hidden /> {filter.doneCount} done
          </button>
          <IconButton icon={Plus} label="New task" title="New task (N)" onClick={() => show("capture")} />
          <IconButton icon={ListTodo} label="To-do list" onClick={() => show("todo")} />
          <IconButton icon={RotateCw} label="Read the board again" onClick={() => void desk.reload()} />
          <RunButton show={show} />
        </div>
      </div>
      <div className="head-row head-needs">
        <section className="needs" aria-label="Needs you">
          {needs.map((x) => (
            <button key={x.id} className={`need ${x.tone}`} data-zero={x.value === 0 || undefined} aria-pressed={focus === x.id} onClick={() => setFocus(focus === x.id ? null : x.id)}>
              <span className="need-value">{x.value}</span>
              <span className="need-label">{x.label}</span>
              {x.sub && <span className="need-sub">{x.sub}</span>}
            </button>
          ))}
          {focus && (
            <button className="need-clear" onClick={() => setFocus(null)} aria-label="Show every card">
              <X size={14} aria-hidden /> Show all
            </button>
          )}
          {ask && noted.length > 0 && (
            <button className="need notes" title="Open the assistant with these cards" onClick={() => ask.text(notesPrompt(noted))}>
              <StickyNote size={14} aria-hidden />
              <span className="need-label">{plural(noted.length, "note")} to deal with</span>
            </button>
          )}
        </section>
        {aside}
      </div>
    </header>
  );
}
