import "./test-environment.ts";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { type Reach, type Snapshot, type TeamCard, whoSees } from "../src/share/team.ts";
import { sessions } from "./auth.ts";
import { type Actor, bootstrap, execute } from "./domain.ts";

const sql = postgres(process.env.TEST_DATABASE_URL!);
const admin = postgres(process.env.TEST_ADMIN_URL!);
after(async () => {
  await Promise.all([sql.end(), admin.end()]);
});

type Args = Record<string, unknown>;
type Result = Record<string, string>;
const person = (name: string): Actor => ({ id: randomUUID(), name, account: `${name.toLowerCase()}@team.example` });
const read = <T>(who: Actor, command: string, args: Args = {}) => execute(sql, who, command, args) as Promise<T>;
const write = (who: Actor, command: string, args: Args, requestId: string = randomUUID()) =>
  execute(sql, who, command, { ...args, requestId }) as Promise<Result>;
const look = (who: Actor, teamId: string) => read<Snapshot>(who, "snapshot", { teamId });
const denied = (work: Promise<unknown>) => assert.rejects(work, /^Error: Forbidden$/);

const boss = person("Boss");
await bootstrap(admin, boss.id, boss.name);

const TASK = { kind: "task", lane: "now", priority: "Normal", project: "Harbour Garden" };
const SHARED = { origin: "card-1", kind: "task", title: "Planting notes", project: "Harbour Garden", priority: "High", story: [] };

async function crew(name: string = randomUUID()) {
  const { id: teamId } = await write(boss, "newTeam", { name });
  const [head, member, other, guest] = ["Huda", "Lina", "Nora", "Sami"].map(person);
  const enter = async (who: Actor, role: "lead" | "member" | "guest", host = head, answers = role === "lead" ? boss : host) => {
    const by = role === "lead" ? boss : host;
    const { token } = await write(by, role === "lead" ? "headLink" : "invite", { teamId, ...(role !== "lead" && { role }) });
    await write(who, "join", { token });
    await write(answers, "answerJoin", { teamId, personId: who.id, yes: true, role });
  };
  await enter(head, "lead");
  await enter(member, "member");
  await enter(other, "member");
  await enter(guest, "guest");
  const add = async (who: Actor, extra: Args = {}) => (await write(who, "addCard", { teamId, title: "Card", ...TASK, ...extra })).id;
  const card = async (who: Actor, cardId: string) => (await look(who, teamId)).cards.find((c) => c.id === cardId);
  const edit = async (who: Actor, by: Actor, cardId: string, patch: Args) =>
    write(who, "editCard", { teamId, cardId, revision: (await card(by, cardId))?.revision ?? 1, patch });
  return { teamId, head, member, other, guest, enter, add, card, edit };
}

void test("a link only asks: nobody sees a team before its head lets them in", async () => {
  const { teamId, head, guest } = await crew();
  const stranger = person("Stranger");
  const { token } = await write(head, "invite", { teamId, role: "member" });
  await write(stranger, "join", { token });
  await denied(look(stranger, teamId));
  assert.deepEqual((await look(head, teamId)).asking.map((p) => [p.name, p.account, p.role]), [["Stranger", "stranger@team.example", "member"]]);
  assert.deepEqual((await look(guest, teamId)).asking, []);
  assert.deepEqual((await read<{ waiting: unknown[] }>(stranger, "me")).waiting.length, 1);
  const answer = { teamId, personId: stranger.id, yes: true, role: "member" };
  await denied(write(guest, "answerJoin", answer));
  await denied(write(stranger, "answerJoin", answer));
  await denied(write(boss, "answerJoin", answer));
  await assert.rejects(write(head, "answerJoin", { ...answer, role: "guest" }), /Conflict/, "the head lets in the role they were shown");
  await write(head, "answerJoin", { ...answer, yes: false });
  await denied(look(stranger, teamId));
  await denied(write(stranger, "join", { token: "wrong" }));
});

void test("a new link replaces the old one, and a removed head's links stop working", async () => {
  const { teamId, head, enter } = await crew();
  const first = await write(head, "invite", { teamId, role: "member" });
  const second = await write(head, "invite", { teamId, role: "member" });
  await denied(write(person("Late"), "join", { token: first.token }));
  const next = person("Next");
  await enter(next, "lead", head, head);
  await write(next, "remove", { teamId, personId: head.id });
  await denied(write(person("Later"), "join", { token: second.token }));
});

void test("who sees a card and what they may do matches the rule the screens show, for every audience", async () => {
  const { teamId, head, member, other, guest, add, edit } = await crew();
  const everyone = [head, member, other, guest];
  const id = await add(member);
  await edit(member, member, await add(member), { audience: "project", assignee: head.id });
  await write(head, "projectPerson", { teamId, projectId: (await look(member, teamId)).projects[0].id, personId: other.id, on: true });
  for (const audience of ["named", "project", "team"] as const) {
    for (const assignee of [undefined, head, other, guest]) {
      for (const readers of [[], [guest], [head]]) {
        const reach: Reach = { audience, assignee: assignee?.id, readers: readers.filter((r) => r !== assignee).map((r) => r.id) };
        await edit(member, member, id, { audience, assignee: assignee?.id ?? null, readers: reach.readers });
        const view = await look(member, teamId);
        const expected = whoSees(reach, member.id, view.projects.find((p) => p.name === TASK.project), view.people).map((p) => p.id);
        const actual: string[] = [];
        for (const who of everyone) {
          const seen = (await look(who, teamId)).cards.find((c) => c.id === id);
          if (!seen) continue;
          actual.push(who.id);
          assert.equal(seen.rights, who === member || who === head ? "all" : who === assignee ? "work" : "read");
        }
        assert.deepEqual(actual.sort(), expected.sort(), JSON.stringify({ audience, assignee: assignee?.name, readers: readers.map((r) => r.name) }));
      }
    }
  }
});

void test("a card shows to a whole project only when the person sharing it can see who that is", async () => {
  const { teamId, head, member, other, add, edit, card } = await crew();
  await add(other);
  const id = await add(member);
  const project = async (who: Actor) => (await look(who, teamId)).projects.find((p) => p.name === TASK.project)!;
  assert.deepEqual((await project(member)).people, []);
  await denied(edit(member, member, id, { audience: "project" }));
  const projectId = (await project(member)).id;
  await write(head, "projectPerson", { teamId, projectId, personId: member.id, on: true });
  await edit(member, member, id, { audience: "project" });
  assert.ok(await card(other, id));
  await write(head, "projectPerson", { teamId, projectId, personId: member.id, on: false });
  assert.deepEqual((await project(member)).people, [other.id]);
  await denied(write(other, "projectPerson", { teamId, projectId, personId: member.id, on: true }));
  const { id: sent } = await write(head, "share", { teamId, personId: member.id, card: { ...SHARED, project: TASK.project } });
  await edit(head, head, sent, { audience: "project" });
  await write(head, "share", { teamId, personId: member.id, card: { ...SHARED, project: "Another project" } });
  assert.equal((await card(head, sent))?.audience, "named");
});

void test("a person who cannot see a card cannot reach it with any command, and a reader can only add notes", async () => {
  const { teamId, head, member, other, add, edit, card } = await crew();
  const id = await add(member, { title: "SECRET" });
  const noteId = (await write(member, "addNote", { teamId, cardId: id, text: "SECRET note" })).id;
  const attempts = (cardId: string): [string, Args][] => [
    ["editCard", { cardId, revision: 1, patch: { lane: "done" } }],
    ["editCard", { cardId, revision: 1, patch: { assignee: other.id } }],
    ["addNote", { cardId, text: "hello" }],
    ["editNote", { cardId, noteId, text: "" }],
    ["park", { cardId, until: null }],
    ["takeBack", { cardId }],
  ];
  const elsewhere = await crew();
  for (const who of [other, head, elsewhere.head, elsewhere.member, boss, person("Nobody")]) {
    for (const [command, args] of attempts(id)) {
      await denied(write(who, command, { teamId, ...args }));
      if (who === elsewhere.head) await denied(write(who, command, { teamId: elsewhere.teamId, ...args }));
    }
    const view = await look(who, teamId).catch(() => ({ cards: [], projects: [] }));
    assert.ok(!JSON.stringify(view).includes("SECRET"));
  }
  await edit(member, member, id, { readers: [other.id] });
  for (const [command, args] of attempts(id).filter(([name]) => !["addNote", "park"].includes(name))) {
    await denied(write(other, command, { teamId, ...args, ...(command === "editCard" && { revision: 2 }) }));
  }
  await write(other, "addNote", { teamId, cardId: id, text: "Seen" });
  assert.equal((await card(member, id))?.story.length, 2);
});

void test("the person doing a card moves and answers it, and cannot retitle or pass it on", async () => {
  const { member, guest, add, edit, card } = await crew();
  const id = await add(member);
  await edit(member, member, id, { assignee: guest.id });
  await edit(guest, guest, id, { lane: "doing" });
  for (const patch of [{ title: "Mine" }, { audience: "team" }, { assignee: null }, { priority: "High" }, { lane: "done", readers: [] }]) await denied(edit(guest, guest, id, patch));
  await edit(guest, guest, id, { lane: "done" });
  assert.ok((await card(member, id))?.doneAt);
  await edit(member, member, id, { lane: "now" });
  assert.equal((await card(guest, id))?.doneAt, undefined);
});

void test("sharing the same desktop card again updates it in place and keeps the team's notes and progress", async () => {
  const { teamId, head, member, other, edit, card } = await crew();
  const story = [{ id: "e1", at: "2027-03-04T08:00:00Z", said: "The designer", text: "v3 is up" }];
  const { id } = await write(member, "share", { teamId, personId: other.id, card: { ...SHARED, next: "Read v3", story } });
  await write(other, "addNote", { teamId, cardId: id, text: "Second layout", re: "e1" });
  await edit(other, other, id, { lane: "doing" });
  const again = await write(member, "share", { teamId, personId: other.id, card: { ...SHARED, title: "Planting notes v4" } });
  assert.equal(again.id, id);
  const seen = (await card(other, id))!;
  assert.deepEqual([seen.title, seen.lane, seen.next, seen.origin, seen.story.map((e) => e.text)], ["Planting notes v4", "doing", undefined, undefined, ["Second layout"]]);
  assert.equal((await card(member, id))?.origin, "card-1");
  assert.equal(await card(head, id), undefined);
  assert.ok(!(await look(head, teamId)).projects.some((p) => p.name === SHARED.project), "a private share does not reveal its project to the head");
});

void test("what I am told a person sees is what the server gives that person", async () => {
  const { teamId, member, other, guest, add, edit } = await crew();
  for (const reach of [{ assignee: other.id }, { audience: "team" }, { readers: [guest.id] }, {}]) await edit(member, member, await add(member), reach);
  await edit(other, other, await add(other, { title: "Not mine" }), { audience: "team" });
  for (const who of [other, guest]) {
    const told = await read<TeamCard[]>(member, "seenAs", { teamId, personId: who.id });
    const got = (await look(who, teamId)).cards.filter((c) => c.steward.id === member.id);
    assert.deepEqual(told.map(({ id, rights, title, story }) => ({ id, rights, title, story })), got.map(({ id, rights, title, story }) => ({ id, rights, title, story })));
  }
  await denied(read(guest, "seenAs", { teamId, personId: other.id }));
  await denied(read(person("Nobody"), "seenAs", { teamId, personId: other.id }));
});

void test("taking a card back removes its text, notes and readers from the database", async () => {
  const { teamId, member, other, card } = await crew();
  const mark = `mark-${randomUUID()}`;
  const { id } = await write(member, "share", { teamId, personId: other.id, card: { ...SHARED, title: mark, body: mark, story: [{ id: "e1", at: "2027-03-04T08:00:00Z", text: mark }] } });
  await denied(write(other, "takeBack", { teamId, cardId: id }));
  await write(member, "takeBack", { teamId, cardId: id });
  assert.equal(await card(other, id), undefined);
  for (const table of ["cards", "notes", "receipts", "audit"]) {
    const [row] = await admin.unsafe(`select count(*)::int as left from bestboy.${table} x where row_to_json(x)::text like '%${mark}%'`);
    assert.equal(row.left, 0, table);
  }
});

void test("removing a person cuts them off at once; their shared cards pass to the head and their private ones stay hidden", async () => {
  const { teamId, head, member, other, enter, add, edit, card } = await crew();
  const given = await add(member);
  await edit(member, member, given, { assignee: other.id });
  const hidden = await add(member, { title: "Private" });
  const doing = await add(other);
  await edit(other, other, doing, { assignee: member.id });
  const request = randomUUID();
  await write(member, "addNote", { teamId, cardId: given, text: "Before" }, request);
  await write(head, "remove", { teamId, personId: member.id });
  await denied(look(member, teamId));
  await denied(write(member, "addNote", { teamId, cardId: given, text: "Before" }, request));
  assert.equal((await card(other, given))?.steward.id, head.id);
  assert.equal((await card(other, doing))?.assignee, undefined);
  assert.equal(await card(head, hidden), undefined);
  await enter(member, "member");
  assert.deepEqual((await look(member, teamId)).cards.map((c) => c.id), [hidden]);
});

void test("a team outlives its head: suspend them, appoint a new one, and nothing is stuck", async () => {
  const { teamId, head, member, enter, add, edit, card } = await crew();
  const id = await add(head);
  await edit(head, head, id, { assignee: member.id });
  await denied(write(member, "suspend", { personId: head.id, on: true }));
  await write(boss, "suspend", { personId: head.id, on: true });
  await denied(read(head, "me"));
  await edit(member, member, id, { lane: "doing" });
  const next = person("Next");
  await enter(next, "lead");
  assert.equal((await card(next, id))?.rights, "all");
  await write(boss, "suspend", { personId: head.id, on: false });
  await denied(look(head, teamId));
  await enter(head, "member", next);
  assert.equal((await look(head, teamId)).role, "member");
});

void test("the administrator cannot make anyone head of a team that has one: its head decides", async () => {
  const { teamId, head, member } = await crew();
  const asks = async (who: Actor) => {
    const { token } = await write(boss, "headLink", { teamId });
    await write(who, "join", { token });
  };
  const teamOf = async () => (await read<{ id: string; asking: unknown[] }[]>(boss, "teams")).find((t) => t.id === teamId)!;
  await asks(boss);
  const answer = { teamId, personId: boss.id, yes: true, role: "lead" };
  await denied(write(boss, "answerJoin", answer));
  assert.equal((await teamOf()).asking.length, 0);
  assert.deepEqual((await look(head, teamId)).asking.map((p) => [p.name, p.role]), [["Boss", "lead"]]);
  await write(head, "answerJoin", { ...answer, yes: false });
  await denied(look(boss, teamId));

  await write(boss, "suspend", { personId: head.id, on: true });
  await asks(member);
  assert.equal((await teamOf()).asking.length, 1, "a member of the team can become its head");
  await write(boss, "answerJoin", { ...answer, personId: member.id });
  assert.equal((await look(member, teamId)).role, "lead");
});

void test("a card its owner alone could see stays hidden after removal, whatever its setting said", async () => {
  const { teamId, head, member, add, edit, card } = await crew();
  const id = await add(member, { project: "Alone" });
  await edit(member, member, id, { audience: "project" });
  assert.equal(await card(head, id), undefined);
  await write(head, "remove", { teamId, personId: member.id });
  assert.equal(await card(head, id), undefined);
});

void test("a guest's card goes only to named people, and a member made a guest keeps only a view of what they had shown widely", async () => {
  const { teamId, head, member, other, guest, add, edit, card } = await crew();
  const id = await add(guest);
  for (const audience of ["team", "project"]) await denied(edit(guest, guest, id, { audience }));
  await edit(guest, guest, id, { assignee: head.id });
  await denied(edit(head, head, id, { audience: "team" }));
  await edit(head, head, id, { readers: [other.id] });
  assert.ok((await look(guest, teamId)).people.some((p) => p.id === other.id), "the guest sees who a head added");
  assert.deepEqual((await look(guest, teamId)).projects.map((p) => p.people), [[]]);
  const wide = await add(member);
  await edit(member, member, wide, { audience: "team" });
  await write(head, "setRole", { teamId, personId: member.id, role: "guest" });
  assert.deepEqual([(await card(member, wide))?.rights, (await card(other, wide))?.steward.id], ["read", head.id]);
});

void test("sharing a long-finished card again opens it again, and its owner can always take it back", async () => {
  const { teamId, member, other, guest, edit, card } = await crew();
  const share = (to: Actor) => write(member, "share", { teamId, personId: to.id, card: SHARED });
  const { id } = await share(other);
  await edit(other, other, id, { lane: "done" });
  await admin`update bestboy.cards set done_at=now()-interval '31 days' where id=${id}`;
  assert.equal(await card(other, id), undefined);
  assert.equal((await card(member, id))?.origin, SHARED.origin);
  await share(guest);
  assert.equal((await card(guest, id))?.lane, "now");
  await write(member, "takeBack", { teamId, cardId: id });
  assert.equal(await card(member, id), undefined);
});

void test("suspending a person while a head lets them in never leaves them inside", async () => {
  const { teamId, head, member } = await crew();
  await write(head, "remove", { teamId, personId: member.id });
  for (let i = 0; i < 25; i++) {
    const { token } = await write(head, "invite", { teamId, role: "member" });
    await write(member, "join", { token });
    await Promise.allSettled([
      write(head, "answerJoin", { teamId, personId: member.id, yes: true, role: "member" }),
      write(boss, "suspend", { personId: member.id, on: true }),
    ]);
    const [row] = await admin`select active from bestboy.members where team=${teamId} and person=${member.id}`;
    assert.equal(row.active, false);
    await write(boss, "suspend", { personId: member.id, on: false });
  }
});

void test("suspension ends sessions and computers, and a new name reaches everyone but never from an old computer", async () => {
  const { teamId, head, member } = await crew();
  const auth = sessions(sql);
  const session = await auth.issue({ ...member, authenticated: 1 }, "");
  const key = (await auth.pair(await auth.deviceCode(member)))!.token;
  const { change } = await look(head, teamId);
  await read({ ...member, name: "Lina Park" }, "me");
  const fresh = await read<Snapshot>(head, "snapshot", { teamId, since: change });
  assert.ok(fresh.people.some((p) => p.name === "Lina Park"));
  assert.equal((await read<{ name: string }>((await auth.device(key))!, "me")).name, "Lina Park");
  await write(boss, "suspend", { personId: member.id, on: true });
  assert.deepEqual([await auth.current(session), await auth.device(key)], [undefined, undefined]);
});

void test("the administrator sees which teams exist and none of their work", async () => {
  const { teamId, head, member, add, edit } = await crew(`Crew ${boss.id}`);
  await edit(member, member, await add(member, { title: "SECRET plan" }), { audience: "team" });
  await denied(look(boss, teamId));
  const teams = await read<{ id: string; heads: string[]; people: number }[]>(boss, "teams");
  assert.deepEqual(teams.find((t) => t.id === teamId), { id: teamId, name: `Crew ${boss.id}`, heads: [head.name], people: 4, asking: [] });
  assert.ok(!JSON.stringify(teams).includes("SECRET"));
  await denied(read(head, "teams"));
  await denied(write(head, "newTeam", { name: "Mine" }));
  await assert.rejects(write(boss, "newTeam", { name: `crew ${boss.id}` }), /Conflict/);
});

void test("five notes at once all arrive, one of two clashing edits wins, and a retry happens once", async () => {
  const { teamId, member, other, add, edit, card } = await crew();
  const id = await add(member);
  await edit(member, member, id, { assignee: other.id });
  await Promise.all([1, 2, 3, 4, 5].map((n) => write(n % 2 ? member : other, "addNote", { teamId, cardId: id, text: `Note ${n}` })));
  assert.equal((await card(member, id))?.story.length, 5);
  const { revision } = (await card(member, id))!;
  const race = await Promise.allSettled([member, other].map((who) => write(who, "editCard", { teamId, cardId: id, revision, patch: { lane: "review" } })));
  assert.deepEqual(race.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  const request = randomUUID();
  const same = { teamId, cardId: id, text: "Once" };
  const sent = await Promise.all([write(member, "addNote", same, request), write(member, "addNote", same, request)]);
  assert.equal(sent[0].id, sent[1].id);
  await assert.rejects(write(member, "addNote", { ...same, text: "Twice" }, request), /Conflict/);
  assert.equal((await card(member, id))?.story.length, 6);
});

void test("an edit racing a removal never lands after it", async () => {
  const { teamId, head, member, other, add, edit, card } = await crew();
  const id = await add(other);
  await edit(other, other, id, { assignee: member.id });
  let landed = 0;
  const notes = Array.from({ length: 20 }, (_, i) => write(member, "addNote", { teamId, cardId: id, text: `n${i}` }).then(() => landed++, () => undefined));
  await write(head, "remove", { teamId, personId: member.id });
  const atRemoval = (await card(other, id))!.story.length;
  await Promise.all(notes);
  assert.equal((await card(other, id))!.story.length, atRemoval);
  assert.equal(landed, atRemoval);
});

void test("an unchanged team answers in one word, and any change or lost access answers in full", async () => {
  const { teamId, head, member, other, add, edit } = await crew();
  const id = await add(member);
  await edit(member, member, id, { readers: [other.id] });
  const { change } = await look(other, teamId);
  assert.deepEqual(await read(other, "snapshot", { teamId, since: change }), { change });
  await edit(member, member, id, { readers: [] });
  assert.deepEqual((await read<Snapshot>(other, "snapshot", { teamId, since: change })).cards, []);
  await write(head, "remove", { teamId, personId: other.id });
  await denied(read(other, "snapshot", { teamId, since: change }));
});

void test("parking hides a card for me alone", async () => {
  const { teamId, member, other, add, edit, card } = await crew();
  const id = await add(member);
  await edit(member, member, id, { assignee: other.id });
  await write(other, "park", { teamId, cardId: id, until: "2027-01-10T06:00:00Z" });
  assert.equal((await read<TeamCard[]>(member, "seenAs", { teamId, personId: other.id }))[0].parkedUntil, undefined);
  assert.ok((await card(other, id))?.parkedUntil);
  assert.equal((await card(member, id))?.parkedUntil, undefined);
});

void test("a guest sees no addresses, no colleagues beyond their cards and no projects of others", async () => {
  const { teamId, member, guest, add, edit } = await crew();
  await edit(member, member, await add(member, { project: "Hidden project" }), { audience: "team" });
  assert.deepEqual((await look(guest, teamId)).people.map((p) => p.id), [guest.id]);
  await edit(member, member, await add(member), { assignee: guest.id });
  const view = await look(guest, teamId);
  assert.deepEqual(view.people.map((p) => [p.name, p.account]).sort(), [["Lina", undefined], ["Sami", undefined]]);
  assert.deepEqual(view.projects.map((p) => [p.name, p.people]), [["Harbour Garden", []]]);
});

void test("unknown fields, unsafe links and private file paths are refused", async () => {
  const { teamId, head, member, other } = await crew();
  const share = (extra: Args) => write(member, "share", { teamId, personId: other.id, card: { ...SHARED, ...extra } });
  for (const extra of [{ source: "Mail" }, { draft: {} }, { link: "Letters/a.md" }, { link: "javascript:alert(1)" }, { due: "tomorrow" }, { brief: { price: "1" } }, { title: " " }, { kind: "draft" }])
    await assert.rejects(share(extra), /Invalid input/, JSON.stringify(extra));
  await denied(write(member, "share", { teamId, personId: person("Outside").id, card: SHARED }));
  await denied(write(member, "drop", { teamId }));
  await denied(write(head, "projectPerson", { teamId, projectId: "nowhere", personId: member.id, on: true }));
  await assert.rejects(read(member, "snapshot", { teamId, generation: "x" }), /Invalid input/);
});

void test("the server's own database login can read no team table directly", async () => {
  for (const table of ["people", "teams", "members", "links", "joins", "projects", "project_people", "cards", "readers", "parks", "notes", "receipts", "audit"]) {
    await assert.rejects(sql.unsafe(`select * from bestboy.${table} limit 1`), { code: "42501" }, table);
  }
  await assert.rejects(sql`select bestboy.snapshot('a','b')`, { code: "42501" });
  await assert.rejects(sql`select bestboy.first_admin('a','b')`, { code: "42501" });
});
