import { type Note, hhmm, isMine } from "../core/model";

export interface Entry {
  note: Note;
  replies: Entry[];
}

export const SHORT_STORY = 3;
const INDENTS = 3;

const isYou = (name: string) => /^you$/i.test(name.trim());

export const inOrder = (notes: Note[]) => [...notes].sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));

export function threadOf(notes: Note[]): Entry[] {
  const sorted = inOrder(notes);
  const ids = new Set(sorted.map((n) => n.id));
  const told = new Set<string>();
  const tell = (note: Note, depth: number): Entry[] => {
    if (told.has(note.id)) return [];
    told.add(note.id);
    const below = sorted.filter((n) => n.re === note.id).flatMap((n) => tell(n, depth + 1));
    return depth < INDENTS ? [{ note, replies: below }] : [{ note, replies: [] }, ...below];
  };
  const roots = sorted.filter((n) => !n.re || !ids.has(n.re)).flatMap((n) => tell(n, 0));
  return [...roots, ...sorted.flatMap((n) => tell(n, 0))];
}

export interface Speaker {
  kind: "you" | "assistant" | "person";
  name: string;
  line: string;
}

export function speakerOf(note: Note): Speaker {
  const mine = isMine(note) || (!!note.from && isYou(note.from));
  const kind = mine ? "you" : note.from ? "person" : "assistant";
  const name = mine ? "You" : (note.from ?? "Assistant");
  const to = note.to ? ` to ${isYou(note.to) ? "you" : note.to}` : "";
  const channel = note.channel ? `, ${note.channel}` : "";
  return { kind, name, line: `${name}${to}${channel}` };
}

export function stamp(ts: string, now = new Date()): string {
  const at = new Date(ts);
  if (Number.isNaN(at.getTime())) return ts;
  const year = at.getFullYear() === now.getFullYear() ? {} : { year: "numeric" as const };
  return `${at.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...year })} ${hhmm(at)}`;
}
