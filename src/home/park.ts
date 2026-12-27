import { addDays, hhmm } from "../core/model";
import { WEEKEND, workWeekStart } from "../core/week";

export interface ParkChoice {
  label: string;
  time: string;
  at: Date;
}

const AFTERNOON = [14, 16];
const SOONEST_MS = 30 * 60000;

const hourOf = (day: Date, hour: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour);

export function parkChoices(now: Date, weekend = WEEKEND): ParkChoice[] {
  const later = AFTERNOON.map((hour) => hourOf(now, hour)).find((at) => at.getTime() - now.getTime() >= SOONEST_MS);
  const nextWeek = hourOf(addDays(now, (workWeekStart(weekend) - now.getDay() + 7) % 7 || 7), 9);
  return [
    ...(later ? [{ label: "This afternoon", time: hhmm(later), at: later }] : []),
    { label: "Tomorrow", time: "09:00", at: hourOf(addDays(now, 1), 9) },
    { label: "Next week", time: `${nextWeek.toLocaleDateString("en-GB", { weekday: "short" })} 09:00`, at: nextWeek },
  ];
}
