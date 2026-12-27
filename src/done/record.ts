import type { DoneItem } from "../core/backend";
import { addDays, dayStart } from "../core/model";

const DAY = 86400000;
const WEEKS = 12;

export const dateOnly = (at: string) => /^\d{4}-\d{2}-\d{2}$/.test(at);

export const closedAt = (at: string) => new Date(dateOnly(at) ? `${at}T12:00:00` : at);

export function closedByWeek(items: DoneItem[], now: Date): number[] {
  const weeks = Array.from({ length: WEEKS }, () => 0);
  for (const item of items) {
    const days = Math.round((+dayStart(now) - +dayStart(closedAt(item.at))) / DAY);
    const week = Math.floor(Math.max(0, days) / 7);
    if (week < WEEKS) weeks[week] += 1;
  }
  return weeks;
}

export function byDay(items: DoneItem[]): { day: Date; items: DoneItem[] }[] {
  const days = new Map<number, DoneItem[]>();
  for (const item of items) {
    const day = +dayStart(closedAt(item.at));
    days.set(day, [...(days.get(day) ?? []), item]);
  }
  return [...days].sort(([a], [b]) => b - a).map(([day, list]) => ({ day: new Date(day), items: list }));
}

export function dayName(day: Date, now: Date): string {
  if (+day === +dayStart(now)) return "Today";
  if (+day === +addDays(now, -1)) return "Yesterday";
  const year = day.getFullYear() === now.getFullYear() ? undefined : "numeric";
  return day.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year });
}

export function searchable(item: DoneItem): string {
  return [item.title, item.body, item.project, item.answer, ...item.notes.map((n) => n.text)].filter(Boolean).join(" ").toLowerCase();
}
