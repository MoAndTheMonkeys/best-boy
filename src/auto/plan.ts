import { CircleHelp, Hourglass, type LucideIcon, PenLine, RefreshCw, StickyNote, Sunrise } from "lucide-react";
import type { Overview } from "../core/backend";
import { hhmm, plural } from "../core/model";
import { SWEEP_CAP } from "./autonomy";

export interface Work {
  id: string;
  icon: LucideIcon;
  label: string;
  about: string;
  task: string;
}

export const OWN = "own";

export const WORK: Work[] = [
  { id: "update", icon: RefreshCw, label: "Keep the board up to date", about: "Reads new mail", task: "" },
  {
    id: "chase",
    icon: Hourglass,
    label: "Chase what I am waiting for",
    about: "Finds the answers and words each follow-up",
    task: "Chase what the owner is waiting for. For every card in the waiting lane, look for an answer in the newest mail and files. Add what came in to its story and refresh its next step. Where nothing came, write the exact follow-up words the owner can send, and to whom, as a note.",
  },
  {
    id: "ready",
    icon: Sunrise,
    label: "Get the next two days ready",
    about: "Gathers what each task due soon needs",
    task: "Get the next two days ready. For every card due today, tomorrow or the day after, find the files, numbers, names and last messages it needs, and note them on the card with their source. Refresh its next step so the owner can act on it at once.",
  },
  {
    id: "notes",
    icon: StickyNote,
    label: "Deal with my notes",
    about: "Does what each note asks and answers on the card",
    task: "Deal with the owner's notes. Find every card where the owner's note has no answer yet. Do what the note asks as far as reading allows, then reply on the card with what you found or what you need from the owner.",
  },
  { id: OWN, icon: PenLine, label: "Something else", about: "Write the task yourself", task: "" },
];

export const HOURS = [2, 4, 8, 12, 24, 72];
export const GAPS = [30, 60, 120, 240];
export const RUNS = [1, 2, 3, 4, 6, 8, 12, 24];

export const hoursText = (hours: number) => (hours > 24 ? `${hours / 24} days` : plural(hours, "hour"));
export const gapText = (minutes: number) => (minutes < 60 ? `${minutes} minutes` : minutes === 60 ? "hour" : `${minutes / 60} hours`);

const RUN_MINUTES = 10;
const CHECK_NOW = "Check now: ";

export interface Plan {
  hours: number;
  every: number;
  runs: number;
}

export function outlook({ hours, every, runs }: Plan, left: number, now: Date): { runs: number; lastAt: Date; limit: "asked" | "time" | "allowance" } {
  const step = every + RUN_MINUTES;
  const slots = Math.floor((hours * 60 - 1) / step) + 1;
  const allowance = left + Math.floor((hours - 1) / 24) * SWEEP_CAP;
  const real = Math.max(0, Math.min(runs, slots, allowance));
  const limit = real === runs ? "asked" : real === slots ? "time" : "allowance";
  return { runs: real, lastAt: new Date(now.getTime() + Math.max(0, real - 1) * step * 60000), limit };
}

export function promise(plan: Plan, left: number, now: Date): string {
  const { runs, lastAt, limit } = outlook(plan, left, now);
  if (!runs) return `No AI run is left today: ${SWEEP_CAP} of ${SWEEP_CAP} were used in the last 24 hours. It starts when one frees up.`;
  const day = lastAt.toDateString() === now.toDateString() ? "" : `${lastAt.toLocaleDateString("en-GB", { weekday: "short" })} `;
  const when = runs === 1 ? "It runs once, now." : `It runs now, then every ${gapText(plan.every)}, up to ${runs} times in all. The last run is about ${day}${hhmm(lastAt)}.`;
  const why = limit === "time" ? ` Only ${runs} fit in ${hoursText(plan.hours)}.` : limit === "allowance" ? ` The limit of ${SWEEP_CAP} AI runs a day allows ${runs}.` : "";
  return when + why;
}

export const workOf = (task: string): Work => WORK.find((w) => w.id !== OWN && w.task === task) ?? { ...WORK[WORK.length - 1], label: task, icon: CircleHelp };

export function reportParts(text: string): { lead: string; rest: string } {
  const plain = text.replace(/\*\*/g, "").replace(/^>\s?/gm, "").trim();
  const end = plain.indexOf("\n");
  return end < 0 ? { lead: plain, rest: "" } : { lead: plain.slice(0, end), rest: plain.slice(end).trim() };
}

export function reportsOf({ session, runs }: Overview) {
  const start = Date.parse(session.started);
  return runs.filter((r) => r.job_id === "sweep" && Date.parse(r.started) >= start && !r.summary?.startsWith(CHECK_NOW));
}
