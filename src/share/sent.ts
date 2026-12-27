import { QUESTIONS } from "../core/model";
import type { Part, Pick, SharedCard } from "./share";
import { type Entry, type Member, type Snapshot, type TeamCard, reachOf, whoSees } from "./team";

export interface Shared {
  card: string;
  team: string;
  pick: Pick;
  sent: SharedCard;
  live: TeamCard;
  seenBy: Member[];
  others: Member[];
}

const has = <T>(key: string, value: T | undefined) => (value ? { [key]: value } : {});

function sentOf(live: TeamCard, origin: string, me: string): SharedCard {
  const brief = Object.fromEntries(QUESTIONS.flatMap(([id]) => (live.brief?.[id] ? [[id, live.brief[id]]] : [])));
  return {
    origin,
    kind: live.kind,
    title: live.title,
    project: live.project,
    priority: live.priority,
    ...has("next", live.next),
    ...has("due", live.due),
    ...has("body", live.body),
    ...has("link", live.link),
    ...(Object.keys(brief).length && { brief }),
    ...(live.answers.length && { answers: live.answers }),
    story: live.story.filter((entry) => entry.shared).map(({ id, at, said, text, re }) => ({ id, at, from: said ?? me, text, ...(re && { re }) })),
  };
}

function pickOf(sent: SharedCard): Pick {
  const plain = (["next", "due", "answers", "body", "link"] as const).filter((part) => sent[part]);
  const asked = QUESTIONS.map(([id]) => id).filter((id) => sent.brief?.[id]);
  return { title: sent.title, parts: [...plain, ...asked] as Part[], entries: sent.story.map((entry) => entry.id) };
}

export function sharedIn(team: string, snapshot: Snapshot, me: { id: string; name: string }): Shared[] {
  return snapshot.cards.flatMap((live) => {
    if (!live.origin || live.steward.id !== me.id) return [];
    const sent = sentOf(live, live.origin, me.name);
    const project = snapshot.projects.find((p) => p.name === live.project);
    const reach = reachOf(live);
    const sees = (assignee: string | undefined) => whoSees({ ...reach, assignee }, me.id, project, snapshot.people).filter((p) => p.id !== me.id);
    return [{ card: live.origin, team, pick: pickOf(sent), sent, live, seenBy: sees(reach.assignee), others: sees(undefined) }];
  });
}

export function othersWhoSee({ others, live }: Shared, project: string, person: string | undefined): Member[] {
  const named = live.audience === "project" && live.project.toLowerCase() !== project.toLowerCase();
  return others.filter((p) => p.id !== person && (!named || live.readers.some((r) => r.id === p.id)));
}

export const teamNotes = (live: TeamCard): Entry[] => live.story.filter((entry) => !entry.shared);

export function forServer({ story, ...card }: SharedCard, me: string) {
  return { ...card, story: story.map(({ from, ...entry }) => ({ ...entry, ...(from !== me && { said: from }) })) };
}
