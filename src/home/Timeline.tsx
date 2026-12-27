import { WEEKEND } from "../core/week";
import type { ReactNode } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { projectColor } from "../core/colors";
import { type CardView, addDays, cardDate, dayStart, heatCaption, isParked, isRtl, monthWeeks, weekHeat, weekPressure } from "../core/model";
import { Button, IconButton } from "../core/ui";

interface Dated {
  c: CardView;
  d: Date;
}

interface CalendarProps {
  cards: CardView[];
  written: Date;
  onOpen: (id: string) => void;
}

const DAY_SLOTS = 2;
const TODAY_SLOTS = 4;

const datedCards = (cards: CardView[], written: Date, today: Date) =>
  cards
    .filter((c) => !c.done)
    .map((c) => ({ c, d: cardDate(c, written) }))
    .filter((x): x is Dated => x.d !== null && !(x.d <= today && isParked(x.c)));

const sameDay = (day: Date) => (x: Dated) => x.d.getTime() === day.getTime();
const isWeekend = (day: Date) => WEEKEND.includes(day.getDay());

function Day({ label, num, className, children }: { label: string; num: string; className?: string; children: ReactNode }) {
  return (
    <div className={`day ${className ?? ""}`}>
      <div className="day-head">
        <span className="day-label">{label}</span>
        <span className="day-num">{num}</span>
      </div>
      <div className="day-items">{children}</div>
    </div>
  );
}

function DayItem({ c, onOpen }: { c: CardView; onOpen: (id: string) => void }) {
  return (
    <button
      className="day-item"
      title={c.title}
      dir={isRtl(c.title) ? "rtl" : "auto"}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(c.id);
      }}
    >
      <i className={`dot c-${projectColor(c.project)}`} />
      <span>{c.title}</span>
    </button>
  );
}

export function WeekStrip({ cards, written, onMonth, onOpen }: CalendarProps & { onMonth: (month: Date) => void }) {
  const today = dayStart(new Date());
  const dated = datedCards(cards, written, today);
  const overdue = dated.filter((x) => x.d < today);
  const later = dated.filter((x) => x.d >= addDays(today, 7));

  const cell = (label: string, num: string, items: Dated[], className = "") => {
    const slots = className.includes("is-today") ? TODAY_SLOTS : DAY_SLOTS;
    const visible = items.length > slots ? items.slice(0, slots - 1) : items;
    const hidden = items.slice(visible.length);
    const size = !items.length ? "is-free" : items.length > DAY_SLOTS && slots === TODAY_SLOTS ? "is-wide" : "";
    return (
      <Day key={label + num} label={label} num={num} className={`${className} ${size}`}>
        {visible.map(({ c }) => (
          <DayItem key={c.id} c={c} onOpen={onOpen} />
        ))}
        {hidden.length > 0 && (
          <button
            className="day-more"
            onClick={(e) => {
              e.stopPropagation();
              onMonth(hidden[0].d);
            }}
          >
            +{hidden.length} more
          </button>
        )}
      </Day>
    );
  };

  return (
    <section className="week" aria-label="Next seven days" onClick={() => onMonth(today)}>
      <button className="open-month" aria-label="Open month calendar" title="Open month calendar">
        <Calendar size={16} aria-hidden />
        {today.toLocaleDateString([], { month: "short" })}
      </button>
      {overdue.length > 0 && cell("Overdue", String(overdue.length), overdue, "is-overdue")}
      {Array.from({ length: 7 }, (_, i) => {
        const day = addDays(today, i);
        const label = i === 0 ? "Today" : i === 1 ? "Tomorrow" : day.toLocaleDateString([], { weekday: "short" });
        const names = [i === 0 && "is-today", i === 1 && "is-next", isWeekend(day) && "is-weekend"].filter(Boolean).join(" ");
        return cell(label, String(day.getDate()), dated.filter(sameDay(day)), names);
      })}
      {later.length > 0 && cell("Later", String(later.length), later)}
    </section>
  );
}

export function MonthCalendar({ cards, written, month, setMonth, onOpen }: CalendarProps & { month: Date; setMonth: (month: Date | null) => void }) {
  const today = dayStart(new Date());
  const dated = datedCards(cards, written, today);
  const shift = (step: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + step, 1));
  return (
    <section className="month" aria-label="Month calendar">
      <div className="month-nav">
        <h2 aria-live="polite">{month.toLocaleDateString([], { month: "long", year: "numeric" })}</h2>
        <IconButton icon={ChevronLeft} label="Previous month" onClick={() => shift(-1)} />
        <IconButton icon={ChevronRight} label="Next month" onClick={() => shift(1)} />
        <Button size="small" kind="quiet" onClick={() => setMonth(today)}>
          Today
        </Button>
        <span className="sub">Meetings, clock time, overdue work and red flags weigh more. Eight points fills the week.</span>
        <Button size="small" kind="secondary" onClick={() => setMonth(null)}>
          Back to week
        </Button>
      </div>
      {monthWeeks(month).map((week) => {
        const pressure = weekPressure(
          week.flatMap((day) => dated.filter(sameDay(day)).map(({ c }) => ({ type: c.type, priority: c.priority, due: c.due, overdue: day < today }))),
        );
        const heat = weekHeat(pressure.points);
        const caption = heatCaption(pressure);
        return (
          <div className="month-week" key={week[0].getTime()}>
            <div className="week-heat" data-heat={heat} role="img" aria-label={`${heat} week, ${caption}, ${pressure.points} of 8`}>
              <strong>{heat}</strong>
              {caption}
            </div>
            {week.map((day) => {
              const outside = day.getMonth() !== month.getMonth();
              const classes = [day.getTime() === today.getTime() && "is-today", isWeekend(day) && "is-weekend", outside && "is-outside"];
              return (
                <Day
                  key={day.getTime()}
                  label={day.toLocaleDateString([], { weekday: "short" })}
                  num={outside || day.getDate() === 1 ? day.toLocaleDateString([], { day: "numeric", month: "short" }) : String(day.getDate())}
                  className={classes.filter(Boolean).join(" ")}
                >
                  {dated.filter(sameDay(day)).map(({ c }) => (
                    <DayItem key={c.id} c={c} onOpen={onOpen} />
                  ))}
                </Day>
              );
            })}
          </div>
        );
      })}
    </section>
  );
}
