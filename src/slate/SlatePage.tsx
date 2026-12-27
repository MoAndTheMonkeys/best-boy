import { type KeyboardEvent, useState } from "react";
import { Bot, CalendarClock } from "lucide-react";
import type { BoardViewProps } from "../app/view";
import { projectColor } from "../core/colors";
import { useHost } from "../core/host";
import { type CardView, explainer } from "../core/model";
import { Button, Empty } from "../core/ui";
import { useMinute } from "../core/useMinute";
import TaskLine from "../home/TaskLine";
import { dayLabel } from "../run/agenda";
import { type Work, slate, standing } from "./slate";
import "./slate.css";

const NO_PROJECT = "No project";
const nameOf = (work: Work) => work.project ?? NO_PROJECT;

export default function SlatePage({ desk, filter, open }: BoardViewProps) {
  const [chosen, setChosen] = useState<string | null>(null);
  const now = new Date(useMinute() * 60000);
  const works = slate(filter.shown, now, desk.written);
  if (chosen === null && works.length) setChosen(nameOf(works[0]));
  if (!works.length) return <Empty title="No tasks match" />;
  const work = works.find((w) => nameOf(w) === chosen) ?? works[0];

  const walk = (e: KeyboardEvent<HTMLElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    const next = step && works[works.indexOf(work) + step];
    if (!next) return;
    e.preventDefault();
    setChosen(nameOf(next));
    e.currentTarget.querySelector<HTMLElement>(`[data-project="${CSS.escape(nameOf(next))}"]`)?.focus();
  };

  return (
    <div className="slate" data-single={works.length === 1 || undefined}>
      {works.length > 1 && (
        <nav className="slate-list" aria-label="Projects, most pressing first" onKeyDown={walk}>
          {works.map((w) => (
            <ProjectButton key={nameOf(w)} work={w} now={now} written={desk.written} chosen={w === work} onChoose={() => setChosen(nameOf(w))} />
          ))}
        </nav>
      )}
      <ProjectSheet key={nameOf(work)} work={work} now={now} written={desk.written} emit={desk.emit} open={open} />
    </div>
  );
}

function ProjectButton({ work, now, written, chosen, onChoose }: { work: Work; now: Date; written: Date; chosen: boolean; onChoose: () => void }) {
  return (
    <button type="button" className={`slate-project c-${projectColor(work.project)}`} data-project={nameOf(work)} data-late={work.overdue.length > 0 || undefined} aria-current={chosen || undefined} tabIndex={chosen ? 0 : -1} onClick={onChoose}>
      <i className="dot" />
      <span className="slate-name">
        <bdi>{nameOf(work)}</bdi>
      </span>
      <span className="slate-next">{work.next ? dayLabel(work.next, now, written) : ""}</span>
      <span className="slate-standing">{standing(work)}</span>
    </button>
  );
}

function ProjectSheet({ work, now, written, emit, open }: { work: Work; now: Date; written: Date; emit: BoardViewProps["desk"]["emit"]; open: (card: string) => void }) {
  const { ask } = useHost();
  const name = nameOf(work);
  const groups: { id: string; title: string; cards: CardView[] }[] = [
    { id: "yours", title: "Your move", cards: work.yours },
    { id: "waiting", title: "Waiting on others", cards: work.waiting },
    { id: "coming", title: "Coming up", cards: work.coming },
    { id: "rest", title: "Later", cards: work.rest },
  ];
  return (
    <section className={`slate-sheet c-${projectColor(work.project)}`} aria-label={name}>
      <header>
        <div>
          <h2>
            <bdi>{name}</bdi>
          </h2>
          <p>{[work.open.length ? `${work.open.length} open` : "Nothing open", work.done && `${work.done} finished`].filter(Boolean).join(", ")}</p>
        </div>
        {ask && <Button size="small" kind="secondary" icon={Bot} onClick={() => ask.text(`Where does ${name} stand? Read its open cards and tell me what is blocked, who I am waiting on, and the one thing I should do next.`)}>
          Ask where it stands
        </Button>}
      </header>
      {work.next && (
        <button type="button" className="slate-date" onClick={() => work.next && open(work.next.id)}>
          <CalendarClock size={16} aria-hidden />
          <span>
            Next date: <b>{dayLabel(work.next, now, written)}</b>, <bdi>{work.next.title}</bdi>
          </span>
        </button>
      )}
      {groups
        .filter((group) => group.cards.length)
        .map((group) => (
          <section key={group.id} data-group={group.id}>
            <h3>
              {group.title} <span>{group.cards.length}</span>
            </h3>
            <ul className="lines">
              {group.cards.map((card) => (
                <TaskLine key={card.id} c={card} now={now} written={written} emit={emit} open={open} about={explainer(card)} />
              ))}
            </ul>
          </section>
        ))}
    </section>
  );
}
