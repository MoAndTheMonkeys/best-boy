import type { Brief, CardType, CardView, DeskEvent, Lane, Note } from "../core/model.ts";

export interface Person {
  id: string;
  name: string;
}
export type Role = "lead" | "member" | "guest";
export type Audience = "named" | "project" | "team";
export type Rights = "all" | "work" | "read";

export interface Entry {
  id: string;
  by: Person;
  said?: string;
  at: string;
  text: string;
  re?: string;
  shared?: boolean;
}

export interface TeamCard {
  id: string;
  revision: number;
  origin?: string;
  project: string;
  kind: Exclude<CardType, "draft">;
  lane: string;
  title: string;
  body?: string;
  next?: string;
  brief?: Partial<Brief>;
  answers: string[];
  answer?: string;
  link?: string;
  due?: string;
  priority: NonNullable<CardView["priority"]>;
  steward: Person;
  assignee?: Person;
  audience: Audience;
  readers: Person[];
  parkedUntil?: string;
  created: string;
  doneAt?: string;
  rights: Rights;
  story: Entry[];
}

export interface Member extends Person {
  account?: string;
  role: Role;
}
export interface Project {
  id: string;
  name: string;
  people: string[];
}
export interface Snapshot {
  change: string;
  role: Role;
  projects: Project[];
  people: Member[];
  asking: Member[];
  cards: TeamCard[];
}

export const TEAM_LANES: Lane[] = [
  { id: "now", title: "To do" },
  { id: "doing", title: "In progress" },
  { id: "waiting", title: "Waiting on others" },
  { id: "review", title: "To review" },
  { id: "later", title: "Later" },
  { id: "done", title: "Done" },
];

export const AUDIENCES: Record<Audience, string> = {
  named: "Only the people named",
  project: "Everyone in the project",
  team: "The whole team",
};

export const ROLES: Record<Role, string> = { lead: "Head", member: "Member", guest: "Guest" };

const NOBODY = { what: "", why: "", who: "", stake: "", when: "" };

export function noteOf(entry: Entry, me: string): Note {
  const mine = entry.by.id === me && !entry.said;
  return {
    id: entry.id,
    ts: entry.at,
    text: entry.text,
    images: [],
    by: mine ? "me" : "team",
    ...(!mine && { from: entry.said ?? entry.by.name }),
    ...(entry.re && { re: entry.re }),
  };
}

function withWhom({ assignee, steward }: TeamCard, me: string): string | undefined {
  const other = assignee && assignee.id !== me ? assignee : steward.id !== me ? steward : undefined;
  return other?.name;
}

export function toCard(t: TeamCard, me: string): CardView {
  return {
    id: t.id,
    lane: t.lane,
    type: t.kind,
    title: t.title,
    body: t.body,
    project: t.project,
    tags: [],
    answers: t.answers,
    due: t.due,
    attachments: [],
    done: t.lane === "done",
    doneAt: t.doneAt ?? null,
    answer: t.answer ?? null,
    notes: t.story.map((entry) => noteOf(entry, me)),
    brief: t.brief && { ...NOBODY, ...t.brief },
    next: t.next,
    link: t.link,
    parkedUntil: t.parkedUntil,
    priority: t.priority,
    editedByMe: false,
    send: { kind: "none" },
    proposed: false,
    since: t.created,
    ...(t.rights !== "all" && { rights: t.rights }),
    with: withWhom(t, me),
  };
}

export interface Command {
  name: string;
  args: Record<string, unknown>;
}

export function commandOf(e: DeskEvent, card: Pick<TeamCard, "id" | "revision"> | undefined): Command {
  const value = e.value as Record<string, unknown> | string | null;
  if (e.action === "propose") {
    const made = value as Record<string, unknown>;
    return { name: "addCard", args: { kind: made.type, lane: made.lane, title: made.title, priority: made.priority, project: made.project ?? "General", ...(made.due ? { due: made.due } : {}) } };
  }
  if (!card) throw new Error("This card is no longer shared with you");
  const at = { cardId: card.id };
  const patch = (change: Record<string, unknown>): Command => ({ name: "editCard", args: { ...at, revision: card.revision, patch: change } });
  switch (e.action) {
    case "done":
      return patch({ lane: "done" });
    case "undone":
      return patch({ lane: "now" });
    case "move":
      return patch({ lane: value });
    case "answer":
      return patch({ answer: value });
    case "priority":
      return patch({ priority: value });
    case "park":
      return { name: "park", args: { ...at, until: value } };
    case "note":
      return { name: "addNote", args: { ...at, ...(typeof value === "string" ? { text: value } : { text: value?.text, ...(value?.re ? { re: value.re } : {}) }) } };
    case "note_edit":
      return { name: "editNote", args: { ...at, noteId: (value as Record<string, unknown>).id, text: (value as Record<string, unknown>).text } };
    default:
      throw new Error("Not available in the team version");
  }
}

export interface Reach {
  assignee?: string;
  audience: Audience;
  readers: string[];
}

export const reachOf = (card: TeamCard): Reach => ({ assignee: card.assignee?.id, audience: card.audience, readers: card.readers.map((r) => r.id) });

export function whoSees(reach: Reach, steward: string, project: Project | undefined, people: Member[]): Member[] {
  const named = new Set([steward, reach.assignee, ...reach.readers]);
  return people.filter(
    (p) => named.has(p.id) || (p.role !== "guest" && (reach.audience === "team" || (reach.audience === "project" && !!project?.people.includes(p.id)))),
  );
}

export const listed = (names: string[]) => new Intl.ListFormat("en").format(names);
