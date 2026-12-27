import type { DoneItem } from "../core/backend";
import { addDays } from "../core/model";
import { closedByWeek } from "./record";

const RADIUS = 18;
const TURN = 2 * Math.PI * RADIUS;

function Ring({ onTime, late, undated }: { onTime: number; late: number; undated: number }) {
  const dated = onTime + late;
  const share = dated ? onTime / dated : 0;
  const gap = onTime && late ? 2 : 0;
  return (
    <figure className="chart ring" aria-label={`On time: ${onTime} of ${dated} items with a due date; ${undated} without one`}>
      <svg viewBox="0 0 44 44" width="44" height="44" aria-hidden="true">
        <circle cx="22" cy="22" r={RADIUS} />
        {onTime > 0 && <circle className="on" cx="22" cy="22" r={RADIUS} strokeDasharray={`${share * TURN - gap} ${TURN}`} />}
        {late > 0 && <circle className="late" cx="22" cy="22" r={RADIUS} strokeDasharray={`${(1 - share) * TURN - gap} ${TURN}`} strokeDashoffset={-share * TURN} />}
      </svg>
      <figcaption>
        <span className="figure-label">On time</span>
        <strong>{dated ? `${Math.round(share * 100)}%` : "–"}</strong>
        <span className="sub">
          {dated ? `${onTime} on time, ${late} late` : "Nothing had a due date"}
          {dated > 0 && undated > 0 && `, ${undated} undated`}
        </span>
      </figcaption>
    </figure>
  );
}

function Weeks({ weeks, now }: { weeks: number[]; now: Date }) {
  const max = Math.max(1, ...weeks);
  const total = weeks.reduce((sum, n) => sum + n, 0);
  const day = (ago: number) => addDays(now, -ago).toLocaleDateString([], { day: "numeric", month: "short" });
  return (
    <figure className="chart weeks" aria-label={`${total} items closed in the last 12 weeks`}>
      <figcaption>
        <span className="figure-label">Last 12 weeks</span>
        <strong>{total}</strong>
        <span className="sub">closed</span>
      </figcaption>
      <div className="bars" aria-hidden="true">
        {weeks
          .map((n, week) => (
            <span key={week} title={`${day(week * 7 + 6)} to ${day(week * 7)}: ${n} closed`}>
              <i data-zero={n === 0 || undefined} style={{ height: `${(n / max) * 100}%` }} />
            </span>
          ))
          .reverse()}
      </div>
    </figure>
  );
}

export default function Figures({ items, overdue, now }: { items: DoneItem[]; overdue: number; now: Date }) {
  const weeks = closedByWeek(items, now);
  const change = weeks[0] - weeks[1];
  const onTime = items.filter((i) => i.onTime === true).length;
  const late = items.filter((i) => i.onTime === false).length;
  return (
    <section className="figures" aria-label="Your record">
      <div className="figure">
        <span className="figure-label">Closed this week</span>
        <strong>{weeks[0]}</strong>
        <span className="sub" title="The last 7 days against the 7 days before">
          {change === 0 ? "Same as last week" : `${Math.abs(change)} ${change > 0 ? "more" : "fewer"} than last week`}
        </span>
      </div>
      <Ring onTime={onTime} late={late} undated={items.length - onTime - late} />
      <div className="figure" data-alert={overdue > 0 || undefined}>
        <span className="figure-label">Overdue now</span>
        <strong>{overdue}</strong>
        <span className="sub">{overdue ? `open ${overdue === 1 ? "task" : "tasks"} on the board` : "Nothing is late"}</span>
      </div>
      <Weeks weeks={weeks} now={now} />
    </section>
  );
}
