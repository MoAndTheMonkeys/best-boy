import { type CardType, type CardView, byPriority, cardDate, dayStart, isParked, matchesFocus, clock } from "../core/model";

export const TYPE_LABEL: Record<CardType, string> = {
  task: "Task",
  decision: "Decision",
  call: "Call",
  draft: "Draft",
  waiting: "Waiting on",
  reminder: "Reminder",
};

const DAY_MS = 86400000;

export const isWaiting = (c: CardView) => !c.done && (c.type === "waiting" || c.lane === "waiting");

export const hasArabic = (text: string) => /\p{Script=Arabic}/u.test(text);

const validDue = (c: CardView, written: Date) => (c.due && cardDate({ due: c.due }, written) ? c.due : null);

export function dueTime(c: CardView): Date | null {
  if (!c.due?.includes("T")) return null;
  const at = new Date(c.due);
  return Number.isNaN(at.getTime()) ? null : at;
}

export function dayLabel(c: CardView, now: Date, written: Date): string {
  const date = cardDate(c, written);
  if (!date) return "";
  if (!validDue(c, written)) {
    const tag = c.tags.find((t) => cardDate({ tags: [t] }, written));
    if (tag && /\b(overdue|late)\b/i.test(tag.text)) return tag.text;
  }
  const days = Math.round((date.getTime() - dayStart(now).getTime()) / DAY_MS);
  const near: Record<number, string> = { [-1]: "Yesterday", 0: "Today", 1: "Tomorrow" };
  const day = near[days] ?? date.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
  const at = dueTime(c);
  return at ? `${day}, ${clock(at)}` : day;
}

const latinDigits = (text: string) =>
  text.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (digit) => String((digit.codePointAt(0) ?? 0) % 16));

const PHONE = /(?<![\d+])\+\d(?:[ ()-]{0,2}\d){7,13}(?!\d)/;

export function phoneOf(c: CardView): string | null {
  for (const text of [c.title, c.body, c.draft?.text, ...c.notes.map((n) => n.text)]) {
    const found = latinDigits(text ?? "").match(PHONE);
    if (found) return found[0];
  }
  return null;
}

export type Reason = "overdue" | "today" | "decision" | "call" | "draft" | "rest";
const REASONS = ["overdue", "today", "decision", "call", "draft"] as const;

export function reasonFor(c: CardView, now: Date, written: Date): Reason {
  return REASONS.find((reason) => matchesFocus(c, reason, now, written)) ?? "rest";
}

export function runOrder(cards: CardView[], now: Date, written: Date): CardView[] {
  const rank = (c: CardView) => {
    const at = REASONS.findIndex((reason) => matchesFocus(c, reason, now, written));
    return at < 0 ? REASONS.length : at;
  };
  const priority = byPriority(written);
  return cards.filter((c) => !c.done && !isParked(c, now)).sort((a, b) => rank(a) - rank(b) || priority(a, b));
}
