export type Tone = "red" | "amber" | "green" | "violet" | "neutral" | "blue";
export type CardType = "task" | "decision" | "call" | "draft" | "waiting" | "reminder";

export interface Draft {
  channel: "message" | "email";
  to: string[];
  cc: string[];
  subject: string;
  text: string;
  author: "assistant" | "me";
}

export interface Note {
  id: string;
  ts: string;
  text: string;
  images: string[];
  by: string;
  re?: string;
  from?: string;
  to?: string;
  channel?: string;
  relays?: string;
  link?: string;
}

export const QUESTIONS = [
  ["what", "What they need"],
  ["why", "Why"],
  ["who", "Who is waiting"],
  ["stake", "At stake"],
  ["when", "Critical when"],
] as const;

export type Brief = Record<(typeof QUESTIONS)[number][0], string>;

type SendState = { kind: "none" } | { kind: "handed"; at: string; detail: string };

export interface CardView {
  id: string;
  lane: string;
  type: CardType;
  title: string;
  body?: string;
  project?: string;
  tags: { text: string; tone: Tone }[];
  answers: string[];
  due?: string | null;
  source?: string;
  draft?: Draft | null;
  attachments: string[];
  done: boolean;
  doneAt: string | null;
  answer: string | null;
  notes: Note[];
  brief?: Brief;
  next?: string;
  link?: string;
  parkedUntil?: string | null;
  priority?: (typeof PRIORITIES)[number];
  editedByMe: boolean;
  send: SendState;
  proposed: boolean;
  since: string;
  rights?: "work" | "read";
  with?: string;
}

export interface Lane {
  id: string;
  title: string;
  hint?: string;
}

export interface Board {
  generatedAt: string;
  lanes: Lane[];
}

export interface DeskEvent {
  ts: string;
  card: string;
  action: string;
  value: unknown;
  by: "me";
  snapshot?: Record<string, unknown>;
}

export const DONE_LANE = "done";

export const LATER_LANE = "later";

export function isParked(c: CardView, now = new Date()): boolean {
  return !c.done && !!c.parkedUntil && Date.parse(c.parkedUntil) > now.getTime();
}

export function laneOf(c: CardView, now = new Date(), lanes?: Lane[]): string {
  if (c.done) return DONE_LANE;
  return isParked(c, now) && (!lanes || lanes.some((l) => l.id === LATER_LANE)) ? LATER_LANE : c.lane;
}

export const isMine = (note: Note) => note.by === "me";

export function unansweredNotes(c: CardView): Note[] {
  if (c.done) return [];
  const replies = c.notes.filter((n) => !isMine(n));
  return c.notes.filter((n) => isMine(n) && !replies.some((r) => r.re === n.id || Date.parse(r.ts) > Date.parse(n.ts)));
}

export function notesPrompt(cards: CardView[]): string {
  const lines = cards.map((c, i) => `${i + 1}. ${c.title} (Task ID ${c.id})`);
  return `I left notes on these cards. Go through them in this order. Read each card and its story, do what my note asks, then add a note on the card saying what you did or what you need from me.\n${lines.join("\n")}`;
}

export function explainer({ next, body }: Pick<CardView, "next" | "body">): string {
  const text = next?.trim() || (body ?? "").trim();
  const line = text.replace(/[`*]/g, "").split(/\n+/)[0].replace(/^\s*(?:[0-9٠-٩]+[.)-]|[-•])\s+/, "").trim();
  return next?.trim() ? line : line.split(/(?<=[.!?؟])\s+/)[0];
}

export function makeEvent(card: CardView | string, action: string, value: unknown = null): DeskEvent {
  const c = typeof card === "string" ? null : card;
  const e: DeskEvent = {
    ts: new Date().toISOString(),
    card: c ? c.id : (card as string),
    action,
    value,
    by: "me",
  };
  if (c && (action === "done" || action === "answer")) {
    e.snapshot = { title: c.title, body: c.body, project: c.project, due: c.due, since: c.since, attachments: c.attachments };
  }
  return e;
}

export function isRtl(text: string | undefined | null): boolean {
  if (!text) return false;
  const arabic = (text.match(/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  return arabic > latin;
}

export interface Counters {
  open: number;
  overdue: number;
  today: number;
  decisions: number;
  drafts: number;
  calls: number;
  nextDue: string | null;
}

export type Focus = "overdue" | "today" | "decision" | "draft" | "call";

export function matchesFocus(c: CardView, focus: Focus, now: Date, written: Date): boolean {
  if (c.done || isParked(c, now)) return false;
  if (focus === "today" || focus === "overdue") return urgency(c, now, written) === focus;
  if (focus === "decision") return c.type === "decision" && !c.answer;
  if (focus === "draft") return c.type === "draft" && c.send.kind === "none";
  return c.type === "call";
}

export function counters(cards: CardView[], now: Date, written: Date): Counters {
  const open = cards.filter((c) => !c.done);
  const matching = (focus: Focus) => open.filter((c) => matchesFocus(c, focus, now, written));
  const today = matching("today");
  const future = today
    .map((c) => c.due)
    .filter((d): d is string => !!d && d.includes("T") && new Date(d) > now)
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  return {
    open: open.length,
    overdue: matching("overdue").length,
    today: today.length,
    decisions: matching("decision").length,
    drafts: matching("draft").length,
    calls: matching("call").length,
    nextDue: future[0] ?? null,
  };
}

export const PRIORITIES = ["Normal", "Medium", "High", "Red flag"] as const;

export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

export const clock = (at: Date) => at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export const hhmm = (at: Date) => at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export function backText(c: CardView, now = new Date()): string | null {
  if (!c.parkedUntil || !isParked(c, now)) return null;
  const at = new Date(c.parkedUntil);
  const days = Math.round((dayStart(at).getTime() - dayStart(now).getTime()) / 86400000);
  const day = days === 0 ? "" : at.toLocaleDateString("en-GB", days < 7 ? { weekday: "short" } : { day: "numeric", month: "short" });
  return ["Back", day, hhmm(at)].filter(Boolean).join(" ");
}

const priorityRank = { "Red flag": 0, High: 1, Medium: 2, Normal: 3 };

export function byPriority(written: Date) {
  return (a: CardView, b: CardView) =>
    priorityRank[a.priority ?? "Normal"] - priorityRank[b.priority ?? "Normal"] ||
    (cardDate(a, written)?.getTime() ?? Infinity) - (cardDate(b, written)?.getTime() ?? Infinity) ||
    (a.due?.includes("T") ? Date.parse(a.due) : Infinity) - (b.due?.includes("T") ? Date.parse(b.due) : Infinity) ||
    0;
}

export function monthWeeks(month: Date) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const count = Math.ceil((first.getDay() + last.getDate()) / 7);
  return Array.from({ length: count }, (_, week) => Array.from({ length: 7 }, (_, day) => addDays(first, week * 7 + day - first.getDay())));
}

export type Heat = "Clear" | "Light" | "Busy" | "Hot";

export interface WeekCard {
  type: CardType;
  priority?: CardView["priority"];
  due?: string | null;
  overdue: boolean;
}

export interface WeekPressure {
  tasks: number;
  meetings: number;
  minutes: number;
  overdue: number;
  flags: number;
  points: number;
}

const MEETING_MINUTES = 60;
const TIMED_MINUTES = 30;

export function weekPressure(cards: WeekCard[]): WeekPressure {
  const pressure: WeekPressure = { tasks: 0, meetings: 0, minutes: 0, overdue: 0, flags: 0, points: 0 };
  for (const card of cards) {
    const meeting = card.type === "call";
    const minutes = meeting ? MEETING_MINUTES : card.due?.includes("T") ? TIMED_MINUTES : 0;
    pressure.tasks += 1;
    pressure.meetings += meeting ? 1 : 0;
    pressure.minutes += minutes;
    pressure.overdue += card.overdue ? 1 : 0;
    pressure.flags += card.priority === "Red flag" ? 1 : 0;
    pressure.points +=
      (meeting ? 2 : 1) +
      (minutes >= MEETING_MINUTES ? 1 : 0) +
      (card.priority === "Red flag" ? 3 : card.priority === "High" ? 1 : 0) +
      (card.overdue ? 2 : 0);
  }
  return pressure;
}

export function weekHeat(points: number): Heat {
  return points >= 8 ? "Hot" : points >= 4 ? "Busy" : points > 0 ? "Light" : "Clear";
}

export function heatCaption(pressure: WeekPressure): string {
  const parts = [
    pressure.flags ? plural(pressure.flags, "flag") : "",
    pressure.overdue ? `${pressure.overdue} overdue` : "",
    pressure.meetings ? plural(pressure.meetings, "meeting") : "",
    pressure.minutes ? `${pressure.minutes} min` : "",
  ].filter(Boolean);
  if (parts.length) return parts.join(" · ");
  return plural(pressure.tasks, "task");
}

export function projectIdentity(name: string): { hue: number; motif: number; mark: string } {
  let hash = 2166136261;
  for (const char of name.trim().toLowerCase()) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 16777619);
  const letters = [...name.trim()].filter((char) => /\p{L}|\p{N}/u.test(char));
  const mark = letters.slice(0, 2).join("") || "•";
  return { hue: (hash >>> 0) % 8, motif: (hash >>> 8) % 4, mark: /^[a-z]/i.test(mark) ? mark.toUpperCase() : mark };
}

function foldCopy(text: string): string {
  return text
    .replace(/[`*]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.…!?,;:]+$/g, "")
    .trim()
    .toLowerCase();
}

export function historyText(title: string, body?: string | null): string {
  const head = title
    .trim()
    .split(/\s+[—–-]\s+/)
    .filter((part, index, parts) => index === 0 || foldCopy(part) !== foldCopy(parts[index - 1]))
    .join(" — ");
  const foldedHead = foldCopy(head);
  const lines = (body ?? "")
    .split(/\n+/)
    .map((line) =>
      line
        .replace(/`([^`]+)`/g, "$1")
        .replace(/\*\*/g, "")
        .trim()
        .split(/(?<=[.!?])\s+/)
        .filter((sentence, index, sentences) => index === 0 || foldCopy(sentence) !== foldCopy(sentences[index - 1]))
        .join(" "),
    )
    .filter(Boolean)
    .filter((line, index, all) => {
      const folded = foldCopy(line);
      if (!folded || folded === foldedHead) return false;
      if (foldedHead && folded.startsWith(foldedHead) && folded.length <= foldedHead.length + 1) return false;
      return index === 0 || folded !== foldCopy(all[index - 1]);
    });
  const prose = lines.join("\n");
  if (!prose) return head;
  if (!foldedHead || foldCopy(prose).startsWith(foldedHead)) return prose;
  return `${head}\n${prose}`;
}

export function taskContext(c: CardView) {
  return [c.project, c.title, `Task ID ${c.id}`].filter(Boolean).join(" · ");
}

export function dueTone(u: ReturnType<typeof urgency>) {
  return u === "overdue" ? "red" : u === "today" ? "today" : "";
}

export function urgency(c: CardView, now: Date, written: Date): "overdue" | "today" | null {
  if (c.done || isParked(c, now)) return null;
  const d = cardDate(c, written);
  if (!d) return null;
  const t = dayStart(now);
  return d < t ? "overdue" : d.getTime() === t.getTime() ? "today" : null;
}

export function flag(c: CardView, level: ReturnType<typeof urgency> = null): { text: string; tone: Tone | "today" } | null {
  if (c.send.kind === "handed") return { text: "Opened in mail", tone: "violet" };
  if (c.answer) return { text: c.answer, tone: "green" };
  const tags = c.tags.filter((x) => x.text.trim().toLowerCase() !== "urgent");
  const t = tags.find((x) => x.tone !== "neutral") ?? tags[0];
  return t ? { text: t.text, tone: dueTone(level) || t.tone } : null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export function dayStart(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

function dueDay(due: string): Date {
  const m = due.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dayStart(new Date(due));
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : new Date(NaN);
}

export function cardDate(c: { due?: string | null; tags?: { text: string }[] }, written: Date): Date | null {
  const due = c.due ? dueDay(c.due) : null;
  if (due && !Number.isNaN(due.getTime())) return due;
  for (const t of c.tags ?? []) {
    const s = t.text.toLowerCase();
    if (/\b(since|from|sent|asked)\b/.test(s)) continue;
    if (/\b(today|tonight)\b/.test(s)) return dayStart(written);
    if (/\btomorrow\b/.test(s)) return addDays(written, 1);
    if (/\b(overdue|late)\b/.test(s)) return addDays(written, -1);
    const m = s.match(/\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/);
    if (m) {
      const month = MONTHS.indexOf(m[2]);
      let d = new Date(written.getFullYear(), month, Number(m[1]));
      if (d < addDays(written, -180)) d = new Date(written.getFullYear() + 1, month, Number(m[1]));
      else if (d > addDays(written, 180)) d = new Date(written.getFullYear() - 1, month, Number(m[1]));
      return d;
    }
  }
  return null;
}

export function timeLeft(iso: string | null, now: Date): string {
  if (!iso) return "none";
  const mins = Math.round((new Date(iso).getTime() - now.getTime()) / 60000);
  if (mins < 60) return `${mins} min`;
  if (mins < 48 * 60) return `${Math.floor(mins / 60)} h`;
  return `${Math.round(mins / 1440)} days`;
}

export function when(s: string | null | undefined): string {
  if (!s) return "";
  const day = /^\d{4}-\d{2}-\d{2}$/.test(s);
  const d = day ? dueDay(s) : new Date(s.replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return s;
  const date = d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
  return day ? date : `${date}, ${clock(d)}`;
}

export function ago(s: string | null | undefined, now = new Date()): string {
  if (!s) return "never";
  const d = new Date(s.replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return s;
  const mins = Math.round((now.getTime() - d.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 48 * 60) return `${Math.round(mins / 60)} h ago`;
  return `${Math.round(mins / 1440)} days ago`;
}
