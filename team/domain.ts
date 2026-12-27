import type { Sql } from "postgres";

export interface Actor {
  id: string;
  name: string;
  account: string;
}

export async function bootstrap(sql: Sql, id: string, name: string): Promise<void> {
  if (!id.trim() || !name.trim()) throw new Error("Missing identity");
  await sql`select bestboy.first_admin(${id},${name})`;
}

type Check = (value: unknown) => boolean;
type Shape = Record<string, Check>;

const text =
  (max: number, empty = false): Check =>
  (v) =>
    typeof v === "string" && !v.includes("\0") && v.length <= max && (empty || !!v.trim());
const oneOf =
  (...values: string[]): Check =>
  (v) =>
    typeof v === "string" && values.includes(v);
const flag: Check = (v) => typeof v === "boolean";
const maybe =
  (check: Check): Check =>
  (v) =>
    v === undefined || check(v);
const orNull =
  (check: Check): Check =>
  (v) =>
    v === null || check(v);
const many =
  (check: Check, max: number): Check =>
  (v) =>
    Array.isArray(v) && v.length <= max && v.every(check);
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const shaped =
  (shape: Shape): Check =>
  (v) =>
    isObject(v) && Object.keys(v).every((key) => Object.hasOwn(shape, key)) && Object.entries(shape).every(([key, check]) => check(v[key]));

const id = text(255);
const line = text(300);
const prose = text(10000);
const due: Check = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}(T[\d:.]{5,12}(Z|[+-]\d{2}:\d{2})?)?$/.test(v) && !Number.isNaN(Date.parse(v));
const moment: Check = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v));
const link: Check = (v) => text(2000)(v) && /^https:\/\/[^\s]+$/i.test(v as string);
const kind = oneOf("task", "decision", "call", "waiting", "reminder");
const lane = oneOf("now", "doing", "waiting", "review", "later", "done");
const priority = oneOf("Normal", "Medium", "High", "Red flag");
const audience = oneOf("named", "project", "team");
const answer = maybe(text(2000));
const entry = shaped({ id, at: moment, said: maybe(line), text: prose, re: maybe(id) });
const shared = shaped({
  origin: id,
  kind,
  title: line,
  project: line,
  priority,
  next: maybe(prose),
  brief: maybe(shaped({ what: answer, why: answer, who: answer, stake: answer, when: answer })),
  body: maybe(prose),
  due: maybe(due),
  link: maybe(link),
  answers: maybe(many(line, 12)),
  story: many(entry, 200),
});
const patch = shaped({
  lane: maybe(lane),
  answer: maybe(line),
  priority: maybe(priority),
  title: maybe(line),
  next: maybe(orNull(prose)),
  due: maybe(orNull(due)),
  assignee: maybe(orNull(id)),
  audience: maybe(audience),
  readers: maybe(many(id, 100)),
});

const READS: Record<string, Shape> = {
  me: {},
  teams: {},
  snapshot: { teamId: id, since: maybe(text(30)) },
  seenAs: { teamId: id, personId: id },
};
const WHOLE: Record<string, Shape> = {
  join: { token: text(100) },
  newTeam: { name: line, mine: maybe(flag) },
  suspend: { personId: id, on: flag },
};
const IN_TEAM: Record<string, Shape> = {
  headLink: {},
  answerJoin: { personId: id, yes: flag, role: oneOf("lead", "member", "guest") },
  invite: { role: oneOf("member", "guest") },
  setRole: { personId: id, role: oneOf("lead", "member", "guest") },
  remove: { personId: id },
  projectPerson: { projectId: id, personId: id, on: flag },
  addCard: { kind, lane, title: line, project: line, priority, due: maybe(due) },
  share: { card: shared, personId: id },
  takeBack: { cardId: id },
  editCard: { cardId: id, revision: (v) => Number.isSafeInteger(v) && Number(v) > 0, patch },
  addNote: { cardId: id, text: prose, re: maybe(id) },
  editNote: { cardId: id, noteId: id, text: text(10000, true) },
  park: { cardId: id, until: orNull(moment) },
};

export const isRead = (command: string) => Object.hasOwn(READS, command);
export const MANAGES = new Set(["join", "newTeam", "suspend", "headLink", "answerJoin", "invite", "setRole", "remove", "projectPerson"]);

function shapeOf(command: string): Shape | undefined {
  if (Object.hasOwn(READS, command)) return READS[command];
  if (Object.hasOwn(WHOLE, command)) return { ...WHOLE[command], requestId: id };
  if (Object.hasOwn(IN_TEAM, command)) return { ...IN_TEAM[command], teamId: id, requestId: id };
}

export async function execute(sql: Sql, actor: Actor, command: string, args: Record<string, unknown>): Promise<unknown> {
  const shape = shapeOf(command);
  if (!actor.id || !shape) throw new Error("Forbidden");
  if (!shaped(shape)(args)) throw new Error("Invalid input");
  try {
    const [row] = await sql`select bestboy.command(${actor.id},${actor.name},${actor.account},${command},${JSON.stringify(args)}::text::jsonb) as result`;
    return row.result;
  } catch (err) {
    const code = (err as { code?: string }).code ?? "";
    if (code === "P0001") throw new Error("Forbidden", { cause: err });
    if (["P0002", "23505", "40001", "40P01"].includes(code)) throw new Error("Conflict", { cause: err });
    if (/^2[23]/.test(code)) throw new Error("Invalid input", { cause: err });
    throw new Error("Team server unavailable", { cause: err });
  }
}
