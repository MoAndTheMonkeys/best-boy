import { useCallback, useEffect, useRef, useState } from "react";
import type { BoardViewProps } from "../app/view";
import { type CardView, DONE_LANE, type Lane, backText, laneOf, makeEvent, urgency } from "../core/model";
import { Empty } from "../core/ui";
import "./board.css";
import Tile from "./Tile";
import { MonthCalendar, WeekStrip } from "./Timeline";
import { type LaneDrag, useLaneDrag } from "./useLaneDrag";

function useOverflowCue(shown: CardView[], month: Date | null) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const mark = () => el.toggleAttribute("data-more", el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    const resized = new ResizeObserver(mark);
    resized.observe(el);
    el.addEventListener("scroll", mark, { passive: true });
    return () => {
      resized.disconnect();
      el.removeEventListener("scroll", mark);
    };
  }, [shown, month]);
  return box;
}

function dropState(lane: Lane, drag: LaneDrag | null) {
  if (!drag || lane.id === DONE_LANE || lane.id === drag.from) return undefined;
  return drag.over === lane.id ? "over" : "ready";
}

export default function BoardPage({ desk, filter, open, board }: BoardViewProps) {
  const { emit, written } = desk;
  const { shown } = filter;
  const [month, setMonth] = useState<Date | null>(null);
  const lanesBox = useOverflowCue(shown, month);
  const move = useCallback((card: string, lane: string) => void emit(makeEvent(card, "move", lane)), [emit]);
  const { drag, start } = useLaneDrag(move);
  const now = new Date();
  const lanes = board.lanes.filter((l) => l.id !== DONE_LANE || filter.showDone);

  if (month) return <MonthCalendar cards={shown} written={written} month={month} setMonth={setMonth} onOpen={open} />;
  return (
    <div className="board">
      <WeekStrip cards={shown} written={written} onMonth={setMonth} onOpen={open} />
      <div ref={lanesBox} className={drag ? "lanes dragging" : "lanes"} onPointerDown={start}>
        {lanes.map((lane) => {
          const cards = shown.filter((c) => laneOf(c, now, board.lanes) === lane.id);
          return (
            <section
              key={lane.id}
              className={cards.length ? "lane" : "lane is-empty"}
              aria-label={lane.title}
              data-lane={lane.id === DONE_LANE ? undefined : lane.id}
              data-drop={dropState(lane, drag)}
            >
              <h2 title={lane.hint}>
                <span dir="auto">{lane.title}</span>
                <small>{cards.length}</small>
              </h2>
              {cards.length > 0 && (
                <div className="lane-cards">
                  {cards.map((c) => (
                    <Tile key={c.id} c={c} level={urgency(c, now, written)} back={backText(c, now)} dragged={drag?.card === c.id} emit={emit} open={open} />
                  ))}
                </div>
              )}
            </section>
          );
        })}
        {!shown.length && <Empty title={desk.cards.some((c) => !c.done) ? "No tasks match" : "Nothing open"} />}
      </div>
    </div>
  );
}
