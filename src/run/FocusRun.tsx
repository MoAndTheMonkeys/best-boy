import { useEffect, useRef, useState } from "react";
import { Check, CornerUpLeft, SkipForward, SquareMenu, Sunset, X } from "lucide-react";
import { projectColor } from "../core/colors";
import { useLayerFocus } from "../core/focus";
import { type CardView, LATER_LANE as LATER, type Lane, isParked, isRtl, makeEvent, plural } from "../core/model";
import { Button, type Icon, IconButton } from "../core/ui";
import type { Emit } from "../core/useDesk";
import Answers, { answersOf } from "../home/Answers";
import { Brief, NextStep, briefOf } from "../home/Brief";
import DraftPreview from "../home/DraftPreview";
import Mark from "../home/Mark";
import { EntryMeta } from "../home/Story";
import { inOrder } from "../home/thread";
import { type Reason, dayLabel, phoneOf, reasonFor, runOrder } from "./agenda";
import { keyOf } from "./keys";
import "./run.css";

type Step = { card: string; title: string } & ({ kind: "done" | "skipped" } | { kind: "answered"; answer: string } | { kind: "moved"; from: string });

const REASON: Record<Reason, { text: string; tone: string }> = {
  overdue: { text: "Overdue", tone: "red" },
  today: { text: "Due today", tone: "today" },
  decision: { text: "Decision", tone: "violet" },
  call: { text: "Call", tone: "green" },
  draft: { text: "Draft to send", tone: "blue" },
  rest: { text: "Open", tone: "" },
};

const ids = (cards: CardView[], written: Date) => runOrder(cards, new Date(), written).map((c) => c.id);

function told(step: Step): string {
  if (step.kind === "answered") return `Answered ${step.answer}`;
  return { done: "Done", skipped: "Skipped", moved: "Moved to later" }[step.kind];
}

export default function FocusRun({
  cards,
  lanes,
  written,
  emit,
  limit,
  open,
  covered,
  onClose,
}: {
  cards: CardView[];
  lanes: Lane[];
  written: Date;
  emit: Emit;
  limit?: number;
  open: (card: string) => void;
  covered: boolean;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const saving = useRef(false);
  useLayerFocus(box);
  const [queue, setQueue] = useState(() => ids(cards, written).slice(0, limit));
  const [position, setPosition] = useState(0);
  const [steps, setSteps] = useState<Step[]>([]);
  const [error, setError] = useState("");

  const waitingCard = (id: string) => cards.find((c) => c.id === id && !c.done && !isParked(c));
  const at = queue.findIndex((id, i) => i >= position && waitingCard(id));
  const card = at < 0 ? null : (waitingCard(queue[at]) ?? null);
  const last = steps[steps.length - 1] as Step | undefined;
  const undoable = !!last && last.kind !== "answered";
  const canMove = !!card && card.lane !== LATER && lanes.some((l) => l.id === LATER);

  useEffect(() => {
    if (!covered) box.current?.focus();
    box.current?.querySelector(".run-item[aria-current]")?.scrollIntoView({ block: "nearest" });
  }, [card?.id, covered]);

  const save = async (work: () => Promise<void>) => {
    if (saving.current) return;
    saving.current = true;
    try {
      await work();
      setError("");
    } catch (failure) {
      setError(`Not saved: ${String(failure)}`);
    }
    saving.current = false;
  };
  const finish = (c: CardView, step: Step, action?: string, value?: string) =>
    save(async () => {
      if (action) await emit(makeEvent(c, action, value));
      setSteps((old) => [...old, step]);
      setPosition(at + 1);
    });
  const tick = (c: CardView) => finish(c, { card: c.id, title: c.title, kind: "done" }, "done");
  const answer = (c: CardView, text: string) => finish(c, { card: c.id, title: c.title, kind: "answered", answer: text }, "answer", text);
  const move = (c: CardView) => finish(c, { card: c.id, title: c.title, kind: "moved", from: c.lane }, "move", LATER);
  const skip = (c: CardView) => finish(c, { card: c.id, title: c.title, kind: "skipped" });
  const undo = () =>
    save(async () => {
      if (!last || last.kind === "answered") return;
      if (last.kind === "done") await emit(makeEvent(last.card, "undone"));
      if (last.kind === "moved") await emit(makeEvent(last.card, "move", last.from));
      setSteps((old) => old.slice(0, -1));
      setPosition(queue.indexOf(last.card));
    });

  const press = (key: string): (() => unknown) | null => {
    if (key === "Escape") return onClose;
    if (key === "u" && undoable) return undo;
    if (!card) return null;
    const choice = /^[1-9]$/.test(key) && card.type === "decision" ? card.answers[Number(key) - 1] : undefined;
    if (choice) return () => answer(card, choice);
    if (key === "d") return () => tick(card);
    if (key === "l" && canMove) return () => move(card);
    if (key === "s") return () => skip(card);
    if (key === "o") return () => open(card.id);
    return null;
  };

  const passed = card ? at : queue.length;
  const left = card ? [] : ids(cards, written);
  const count = (kind: Step["kind"]) => steps.filter((s) => s.kind === kind).length;
  const totals = [
    [count("done"), "done"],
    [count("answered"), "answered"],
    [count("moved"), "moved to later"],
    [count("skipped"), "skipped"],
  ].filter(([n]) => n);

  return (
    <div
      ref={box}
      tabIndex={-1}
      className="run"
      role="dialog"
      aria-modal={!covered}
      aria-label="Run the day"
      onKeyDown={(e) => {
        if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
        const action = press(keyOf(e.nativeEvent));
        if (!action) return;
        e.preventDefault();
        void action();
      }}
    >
      <aside className="run-rail">
        <header className="run-head">
          <h2>Run the day</h2>
          <span>{card ? `${at + 1} of ${queue.length}` : `${queue.length} gone through`}</span>
        </header>
        <div className="run-bar" role="progressbar" aria-label="Cards gone through" aria-valuemin={0} aria-valuemax={queue.length} aria-valuenow={passed}>
          <i style={{ width: `${queue.length ? (passed / queue.length) * 100 : 100}%` }} />
        </div>
        <ol className="run-queue" aria-label="Cards in this run">
          {queue.map((id, i) => {
            const c = cards.find((x) => x.id === id);
            if (!c) return null;
            const went = [...steps].reverse().find((s) => s.card === id);
            return <QueueItem key={id} c={c} went={went} current={i === at} jump={waitingCard(id) ? () => setPosition(i) : undefined} />;
          })}
        </ol>
        <div className="run-last" role="status">
          {error ? (
            <span className="error">{error}</span>
          ) : (
            last && (
              <p>
                {told(last)}: <bdi>{last.title}</bdi>
              </p>
            )
          )}
          {undoable && (
            <Button size="small" kind="secondary" icon={CornerUpLeft} aria-label="Undo" onClick={() => void undo()}>
              Undo <kbd>U</kbd>
            </Button>
          )}
          {last?.kind === "answered" && (
            <Button size="small" kind="secondary" onClick={() => open(last.card)}>
              Change answer
            </Button>
          )}
        </div>
      </aside>
      <div className="run-main">
        <IconButton className="run-close" icon={X} label="Leave the run (Esc)" onClick={onClose} />
        {card ? (
          <>
            <div className="run-body">
              <RunCard key={card.id} card={card} written={written} onAnswer={(text) => void answer(card, text)} />
            </div>
            <div className="run-actions" role="group" aria-label="What to do">
              <Button kind={card.draft || answersOf(card).length ? "secondary" : "primary"} icon={Check} aria-label="Done" onClick={() => void tick(card)}>
                Done <kbd>D</kbd>
              </Button>
              <Button kind={card.draft ? "primary" : "secondary"} icon={SquareMenu} aria-label={card.draft ? "Open to review" : "Open details"} onClick={() => open(card.id)}>
                {card.draft ? "Open to review" : "Details"} <kbd>O</kbd>
              </Button>
              {canMove && (
                <Button kind="secondary" icon={Sunset} aria-label="Move to later" onClick={() => void move(card)}>
                  Later <kbd>L</kbd>
                </Button>
              )}
              <Button kind="quiet" icon={SkipForward} aria-label="Skip" onClick={() => void skip(card)}>
                Skip <kbd>S</kbd>
              </Button>
            </div>
          </>
        ) : (
          <div className="run-body">
            <div className="run-end">
              <h2>{queue.length ? "End of the run" : "Nothing needs you"}</h2>
              {totals.length > 0 && <p>{totals.map(([n, word]) => `${n} ${word}`).join(", ")}</p>}
              <div className="run-end-actions">
                <Button onClick={onClose}>Back to the desk</Button>
                {left.length > 0 && (
                  <Button
                    kind="secondary"
                    onClick={() => {
                      setQueue(left);
                      setPosition(0);
                      setSteps([]);
                    }}
                  >
                    Go through the {left.length} still open
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const WENT: Record<Step["kind"], Icon> = { done: Check, answered: Check, moved: Sunset, skipped: SkipForward };

function QueueItem({ c, went, current, jump }: { c: CardView; went: Step | undefined; current: boolean; jump: (() => void) | undefined }) {
  const Went = went ? WENT[went.kind] : null;
  const closed = c.done || went?.kind === "done" || went?.kind === "answered";
  return (
    <li>
      <button type="button" className={`run-item ${closed ? "is-done" : ""}`} aria-current={current ? "step" : undefined} disabled={!jump} onClick={jump}>
        {Went && !current ? (
          <span className={`mark ${closed ? "is-call" : ""}`} role="img" aria-label={went ? told(went) : ""}>
            <Went size={15} aria-hidden />
          </span>
        ) : (
          <Mark c={c} />
        )}
        <bdi>{c.title}</bdi>
      </button>
    </li>
  );
}

function RunCard({ card, written, onAnswer }: { card: CardView; written: Date; onAnswer: (answer: string) => void }) {
  const now = new Date();
  const reason = REASON[reasonFor(card, now, written)];
  const day = dayLabel(card, now, written);
  const phone = card.type === "call" ? phoneOf(card) : null;
  const brief = briefOf(card);
  const newest = inOrder(card.notes)[card.notes.length - 1];
  return (
    <article className="run-card" data-run={card.id} dir={isRtl(card.title) ? "rtl" : undefined}>
      <header>
        <div className="run-meta">
          <span className={`pill ${reason.tone}`}>{reason.text}</span>
          {card.priority && card.priority !== "Normal" && <span className={`pill ${card.priority === "Medium" ? "today" : "red"}`}>{card.priority}</span>}
          {card.project && (
            <span className={`proj-tag c-${projectColor(card.project)}`}>
              <i className="dot" />
              <bdi>{card.project}</bdi>
            </span>
          )}
          {day && <span>{day}</span>}
        </div>
        <h1 dir="auto">{card.title}</h1>
      </header>
      <NextStep c={card} />
      {phone && (
        <p className="run-phone">
          <bdi>{phone}</bdi>
        </p>
      )}
      <Answers c={card} size="large" keys onAnswer={onAnswer} />
      {card.draft && <DraftPreview d={card.draft} />}
      {brief.length ? (
        <Brief rows={brief} />
      ) : (
        card.body && (
          <p className="run-text" dir="auto">
            {card.body}
          </p>
        )
      )}
      {newest && (
        <section className="run-story" aria-label="Latest in the story">
          <EntryMeta note={newest} />
          <p dir="auto">{newest.text}</p>
          {card.notes.length > 1 && <p className="sub">{plural(card.notes.length - 1, "earlier entry", "earlier entries")} in Details</p>}
        </section>
      )}
    </article>
  );
}
