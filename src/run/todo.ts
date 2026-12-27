import { type CardView, byPriority, cardDate, dayStart, explainer, isParked, matchesFocus, urgency, clock } from "../core/model";
import { TYPE_LABEL, dayLabel, dueTime, hasArabic, isWaiting, phoneOf } from "./agenda";

export interface TodoEntry {
  card: CardView;
  time: string;
  about: string;
  details: string[];
}

interface TodoSection {
  id: "overdue" | "timed" | "todo" | "calls" | "decisions" | "waiting" | "drafts";
  title: string;
  entries: TodoEntry[];
}

export interface Todo {
  date: string;
  scope: string;
  sections: TodoSection[];
  finished: CardView[];
}

export function todoOf(cards: CardView[], scope: string[], now: Date, written: Date): Todo {
  const open = cards.filter((c) => !c.done && !isParked(c, now)).sort(byPriority(written));
  const listed = new Set<string>();
  const take = (matches: (c: CardView) => boolean) => {
    const found = open.filter((c) => !listed.has(c.id) && matches(c));
    for (const c of found) listed.add(c.id);
    return found;
  };
  const describe = (c: CardView, extra: string[] = [], time = ""): TodoEntry => {
    const phone = c.type === "call" ? phoneOf(c) : null;
    return {
      card: c,
      time,
      about: [phone, explainer(c)].filter(Boolean).join(" · "),
      details: [...extra, phone, c.project].filter((x): x is string => !!x),
    };
  };
  const kind = (c: CardView) => (c.type === "task" ? [] : [TYPE_LABEL[c.type]]);
  const lateness = (c: CardView) => {
    const day = dayLabel(c, now, written);
    return /^(overdue|late)/i.test(day) ? day : `Due ${day.replace(/^Yesterday/, "yesterday")}`;
  };
  const choices = (c: CardView) => (c.answers.length ? [c.answers.join(" / ")] : []);

  const overdue = take((c) => urgency(c, now, written) === "overdue").sort((a, b) => +(cardDate(a, written) ?? 0) - +(cardDate(b, written) ?? 0));
  const timed = take((c) => urgency(c, now, written) === "today" && !!dueTime(c)).sort((a, b) => +(dueTime(a) ?? 0) - +(dueTime(b) ?? 0));
  const calls = take((c) => matchesFocus(c, "call", now, written));
  const decisions = take((c) => matchesFocus(c, "decision", now, written));
  const drafts = take((c) => matchesFocus(c, "draft", now, written));
  const waiting = take(isWaiting);
  const plain = (c: CardView) => c.type === "task" || c.type === "reminder";
  const todo = take((c) => plain(c) && (urgency(c, now, written) === "today" || (c.lane === "now" && !cardDate(c, written))));

  const sections: TodoSection[] = [
    { id: "overdue", title: "Overdue", entries: overdue.map((c) => describe(c, [...kind(c), lateness(c)])) },
    { id: "timed", title: "Today by time", entries: timed.map((c) => describe(c, kind(c), clock(dueTime(c) ?? now))) },
    { id: "todo", title: "Today", entries: todo.map((c) => describe(c)) },
    { id: "calls", title: "Calls", entries: calls.map((c) => describe(c)) },
    { id: "decisions", title: "Decisions", entries: decisions.map((c) => describe(c, choices(c))) },
    { id: "waiting", title: "Waiting on", entries: waiting.map((c) => describe(c)) },
    { id: "drafts", title: "Drafts to send", entries: drafts.map((c) => describe(c)) },
  ];
  return {
    date: now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    scope: scope.length ? scope.join(", ") : "All projects",
    sections: sections.filter((s) => s.entries.length),
    finished: cards.filter((c) => c.done && !!c.doneAt && +dayStart(new Date(c.doneAt)) === +dayStart(now)),
  };
}

const isolate = (text: string) => `\u2068${text}\u2069`;

function line(parts: string[]): string {
  const mixed = parts.some(hasArabic);
  return `- ${parts.map((part) => (mixed ? isolate(part) : part)).join(" · ")}`;
}

export function todoText(sheet: Todo): string {
  const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
  const head = `To-do list · ${sheet.date}\n${hasArabic(sheet.scope) ? isolate(sheet.scope) : sheet.scope}`;
  const sections = sheet.sections.map(
    (s) => `${s.title}\n${s.entries.map((e) => line([e.time, e.card.title, ...e.details].filter(Boolean).map(oneLine))).join("\n")}`,
  );
  return [head, ...(sections.length ? sections : ["Nothing open for today."])].join("\n\n");
}
