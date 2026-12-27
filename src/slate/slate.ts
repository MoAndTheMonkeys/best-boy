import { type CardView, byPriority, cardDate, isParked, matchesFocus, urgency } from "../core/model";
import { isWaiting } from "../run/agenda";

export interface Work {
  project: string | null;
  open: CardView[];
  done: number;
  overdue: CardView[];
  next: CardView | null;
  yours: CardView[];
  waiting: CardView[];
  coming: CardView[];
  rest: CardView[];
}

const WAITS_FOR_YOU = ["overdue", "today", "decision", "call", "draft"] as const;

function describe(project: string | null, cards: CardView[], now: Date, written: Date): Work {
  const open = cards.filter((c) => !c.done).sort(byPriority(written));
  const when = (c: CardView) => (c.due?.includes("T") ? Date.parse(c.due) : 0) || (cardDate(c, written)?.getTime() ?? Infinity);
  const soonest = (a: CardView, b: CardView) => when(a) - when(b);
  const overdue = open.filter((c) => urgency(c, now, written) === "overdue");
  const dated = open.filter((c) => cardDate(c, written) && !isParked(c, now) && !overdue.includes(c)).sort(soonest);
  const waiting = open.filter(isWaiting);
  const yours = open.filter((c) => !isWaiting(c) && !isParked(c, now) && (c.lane === "now" || WAITS_FOR_YOU.some((focus) => matchesFocus(c, focus, now, written))));
  const taken = new Set([...waiting, ...yours]);
  const coming = dated.filter((c) => !taken.has(c));
  return { project, open, done: cards.length - open.length, overdue, next: dated[0] ?? null, yours, waiting, coming, rest: open.filter((c) => !taken.has(c) && !coming.includes(c)) };
}

export function standing({ open, done, overdue, yours, waiting }: Work): string {
  const parts = [overdue.length && `${overdue.length} overdue`, yours.length && `${yours.length} for you`, waiting.length && `${waiting.length} waiting on others`].filter(Boolean);
  if (parts.length) return parts.join(", ");
  return open.length ? `${open.length} open, nothing pressing` : `All ${done} done`;
}

export function slate(cards: CardView[], now: Date, written: Date): Work[] {
  const groups = new Map<string | null, CardView[]>();
  for (const c of cards) {
    const project = c.project?.trim() || null;
    groups.set(project, [...(groups.get(project) ?? []), c]);
  }
  const need = (work: Work) => [
    work.project ? 1 : 0,
    work.overdue.length,
    work.open.filter((c) => c.priority === "Red flag").length,
    work.open.filter((c) => urgency(c, now, written) === "today").length,
    work.yours.length,
    work.waiting.length,
    work.open.length,
  ];
  return [...groups]
    .map(([project, group]) => describe(project, group, now, written))
    .sort((a, b) => {
      const [x, y] = [need(a), need(b)];
      const first = x.findIndex((value, i) => value !== y[i]);
      return first < 0 ? (a.project ?? "").localeCompare(b.project ?? "") : y[first] - x[first];
    });
}
