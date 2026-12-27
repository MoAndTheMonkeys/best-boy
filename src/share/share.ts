import { type Brief, type CardType, type CardView, type Note, QUESTIONS, isMine } from "../core/model";

export interface SharedEntry {
  id: string;
  at: string;
  from: string;
  text: string;
  re?: string;
}

export interface SharedCard {
  origin: string;
  kind: Exclude<CardType, "draft">;
  title: string;
  project: string;
  priority: NonNullable<CardView["priority"]>;
  next?: string;
  brief?: Partial<Brief>;
  body?: string;
  due?: string;
  link?: string;
  answers?: string[];
  story: SharedEntry[];
}

type Question = keyof Brief;
export type Part = "next" | "due" | "answers" | "body" | "link" | Question;

export interface Pick {
  title: string;
  parts: Part[];
  entries: string[];
}

const PLAIN: { id: Part; label: string; text: (c: CardView) => string | undefined }[] = [
  { id: "next", label: "Next step", text: (c) => c.next },
  { id: "due", label: "Due date", text: (c) => c.due ?? undefined },
  { id: "answers", label: "The answers to choose from", text: (c) => (c.type === "decision" ? c.answers.join(" / ") : undefined) },
];
const REST: typeof PLAIN = [
  { id: "body", label: "Full text", text: (c) => c.body },
  { id: "link", label: "Link", text: (c) => (/^https:\/\//i.test(c.link ?? "") ? c.link : undefined) },
];
const ASKED: typeof PLAIN = QUESTIONS.map(([id, label]) => ({ id, label, text: (c: CardView) => c.brief?.[id] }));
const PARTS = [...PLAIN, ...ASKED, ...REST];

const FIRST: Part[] = ["next", "due", "answers", "what"];

export interface Choice {
  id: Part;
  label: string;
  text: string;
}

export function choicesOf(c: CardView): Choice[] {
  return PARTS.flatMap(({ id, label, text }) => {
    const said = text(c)?.trim();
    return said ? [{ id, label, text: said }] : [];
  });
}

export function firstPick(c: CardView): Pick {
  return { title: c.title, parts: choicesOf(c).flatMap(({ id }) => (FIRST.includes(id) ? [id] : [])), entries: [] };
}

function writerOf(note: Note): string {
  const name = (note.from ?? "Assistant").replace(/\s*<[^<>]+>$/, "").trim();
  return !name || /\S@\S/.test(name) ? "Sender without a name" : name;
}

function entryOf(note: Note, owner: string, told: string[]): SharedEntry {
  return {
    id: note.id,
    at: note.ts,
    from: isMine(note) ? owner : writerOf(note),
    text: note.text,
    ...(note.re && told.includes(note.re) && { re: note.re }),
  };
}

export function sharedCard(c: CardView, pick: Pick, owner: string): SharedCard {
  const said = new Map(choicesOf(c).map(({ id, text }) => [id, text]));
  const take = (id: Part) => (pick.parts.includes(id) ? said.get(id) : undefined);
  const brief = Object.fromEntries(QUESTIONS.flatMap(([id]) => (take(id) ? [[id, take(id)]] : []))) as Partial<Brief>;
  const plain = { next: take("next"), due: take("due"), body: take("body"), link: take("link") };
  return {
    origin: c.id,
    kind: c.type === "draft" ? "task" : c.type,
    title: pick.title.trim(),
    project: c.project?.trim() || "General",
    priority: c.priority ?? "Normal",
    ...Object.fromEntries(Object.entries(plain).filter(([, text]) => text)),
    ...(Object.keys(brief).length && { brief }),
    ...(take("answers") && { answers: c.answers }),
    story: c.notes.filter((n) => pick.entries.includes(n.id)).map((n) => entryOf(n, owner, pick.entries)),
  };
}

const NAMES: [keyof SharedCard, string][] = [
  ["title", "Title"],
  ["project", "Project"],
  ["priority", "Priority"],
  ["next", "Next step"],
  ["due", "Due date"],
  ["answers", "The answers to choose from"],
  ["brief", "The five answers"],
  ["body", "Full text"],
  ["link", "Link"],
  ["story", "Story"],
];

const comparable = (card: SharedCard): SharedCard => ({
  ...card,
  story: card.story.map(({ id, at, from, text, re }) => ({ id, at: String(Date.parse(at)), from, text, re })).sort((a, b) => a.id.localeCompare(b.id)),
});

export function changedSince(sent: SharedCard, mine: SharedCard): string[] {
  const [before, now] = [comparable(sent), comparable(mine)];
  return NAMES.filter(([key]) => JSON.stringify(before[key] ?? null) !== JSON.stringify(now[key] ?? null)).map(([, name]) => name);
}
