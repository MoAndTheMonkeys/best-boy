import { expect, it } from "vitest";
import type { CardView } from "../core/model";
import { captureEvent, captureLanes, suggestProjects } from "../capture/capture";
import { slate, standing } from "../slate/slate";
import { dayLabel, phoneOf, runOrder } from "./agenda";
import { todoOf, todoText } from "./todo";
import { keyOf } from "./keys";

const now = new Date(2037, 11, 22, 9, 0);
const card = (id: string, over: Partial<CardView> = {}): CardView => ({
  id,
  lane: "later",
  type: "task",
  title: id,
  tags: [],
  answers: [],
  attachments: [],
  done: false,
  doneAt: null,
  answer: null,
  notes: [],
  editedByMe: false,
  send: { kind: "none" },
  proposed: false,
  since: "2037-12-22T07:00:00Z",
  ...over,
});
const draft = (text: string): CardView["draft"] => ({ channel: "message", to: ["Sara"], cc: [], subject: "", text, author: "assistant" });
const at = (hour: number) => new Date(2037, 11, 22, hour).toISOString();

it("runs overdue, today, decisions, calls, drafts, then the rest by priority", () => {
  const cards = [
    card("plain"),
    card("flagged", { priority: "Red flag" }),
    card("draft", { type: "draft", draft: draft("hi") }),
    card("call", { type: "call" }),
    card("decision", { type: "decision" }),
    card("today", { due: "2037-12-22" }),
    card("late decision", { type: "decision", due: "2037-12-20" }),
    card("closed", { done: true, due: "2037-12-20" }),
    card("parked", { due: "2037-12-20", parkedUntil: at(14) }),
  ];
  expect(runOrder(cards, now, now).map((c) => c.id)).toEqual(["late decision", "today", "decision", "call", "draft", "flagged", "plain"]);
});

it("groups the slate by title, most pressing first, and leaves cards without a project last", () => {
  const works = slate(
    [
      card("loose", { due: "2037-12-01" }),
      card("a decision", { project: "Quiet", type: "decision" }),
      card("a late", { project: "Busy", due: "2037-12-20" }),
      card("a later", { project: "Busy", due: "2037-12-30" }),
      card("a next", { project: "Busy", due: "2037-12-24", type: "waiting", lane: "waiting" }),
      card("a plain", { project: "Busy" }),
      card("a closed", { project: "Busy", done: true }),
    ],
    now,
    now,
  );
  expect(works.map((w) => w.project)).toEqual(["Busy", "Quiet", null]);
  const [busy, quiet] = works;
  expect(busy.next?.id).toBe("a next");
  expect(busy.overdue.map((c) => c.id)).toEqual(["a late"]);
  expect(busy.yours.map((c) => c.id)).toEqual(["a late"]);
  expect(busy.waiting.map((c) => c.id)).toEqual(["a next"]);
  expect(busy.coming.map((c) => c.id)).toEqual(["a later"]);
  expect(busy.rest.map((c) => c.id)).toEqual(["a plain"]);
  expect(standing(busy)).toBe("1 overdue, 1 for you, 1 waiting on others");
  expect([busy.open.length, busy.done]).toEqual([4, 1]);
  expect([quiet.next, quiet.yours.length]).toEqual([null, 1]);
});

it("lists each card once on the to-do list, timed items in order", () => {
  const sheet = todoOf(
    [
      card("five", { due: at(17) }),
      card("ten", { due: at(10), type: "call", body: "Ring +44 20 7946 0001" }),
      card("late", { due: "2037-12-20", type: "decision" }),
      card("call", { type: "call", due: "2037-12-22" }),
      card("now", { lane: "now" }),
      card("next week", { lane: "now", due: "2037-12-29" }),
      card("later"),
      card("sent", { type: "draft", draft: draft("x"), send: { kind: "handed", at: "x", detail: "" } }),
      card("finished", { done: true, doneAt: at(8) }),
      card("finished before", { done: true, doneAt: "2037-12-20T08:00:00Z" }),
    ],
    [],
    now,
    now,
  );
  expect(sheet.sections.map((s) => [s.id, s.entries.map((e) => e.card.id)])).toEqual([
    ["overdue", ["late"]],
    ["timed", ["ten", "five"]],
    ["todo", ["now"]],
    ["calls", ["call"]],
  ]);
  expect(sheet.sections[1].entries[0].details).toEqual(["Call", "+44 20 7946 0001"]);
  expect(sheet.finished.map((c) => c.id)).toEqual(["finished"]);
  expect(sheet.scope).toBe("All projects");
});

it("isolates mixed Arabic lines and keeps English lines plain", () => {
  const text = todoText(
    todoOf([card("a", { type: "decision", title: "هل نزرع الزيتون؟", project: "School Courtyard", answers: ["نعم", "لا"] }), card("b", { type: "call", title: "Nadia", project: "School Courtyard" })], ["School Courtyard"], now, now),
  );
  expect(text).toContain("- \u2068هل نزرع الزيتون؟\u2069 · \u2068نعم / لا\u2069 · \u2068School Courtyard\u2069");
  expect(text).toContain("Calls\n- Nadia · School Courtyard");
  expect(todoText(todoOf([], [], now, now))).toContain("Nothing open for today.");
});

it("takes a phone number only from the card itself", () => {
  expect(phoneOf(card("a", { draft: draft("Ring +44 20 7946 0001") }))).toBe("+44 20 7946 0001");
  expect(phoneOf(card("b", { body: "رقمه +٤٤٢٠٧٩٤٦٠٠٠١" }))).toBe("+442079460001");
  expect(phoneOf(card("c", { body: "Ticket 0098700345 of 2037-08-14, 730,500 seeds" }))).toBeNull();
});

it("dates a card from its tags and its due date", () => {
  expect(dayLabel(card("a", { tags: [{ text: "overdue", tone: "red" }] }), now, now)).toBe("overdue");
  expect(dayLabel(card("b", { due: "2037-12-23" }), now, now)).toBe("Tomorrow");
  expect(dayLabel(card("c", { due: at(17) }), now, now)).toMatch(/^Today, /);
  expect(dayLabel(card("d"), now, now)).toBe("");
});

it("proposes a captured card in the shape the board reads", () => {
  const capture = { title: " Ring the nursery ", project: "harbour garden ", lane: "calls", date: "2037-12-24", time: "", priority: "High" as const };
  const event = captureEvent(capture, ["Harbour Garden"]);
  expect(event).toMatchObject({ action: "propose", by: "me", card: (event.value as CardView).id });
  expect(event.value).toMatchObject({ lane: "calls", type: "call", title: "Ring the nursery", project: "Harbour Garden", due: "2037-12-24", priority: "High" });
  expect(captureEvent(capture, []).card).not.toBe(event.card);
  const timed = captureEvent({ ...capture, project: "", lane: "now", time: "15:00" }, []).value;
  expect(timed).toMatchObject({ type: "task", due: new Date("2037-12-24T15:00").toISOString() });
  expect(timed).not.toHaveProperty("project");
});

it("offers the lanes a new task can go to and matching projects", () => {
  expect(captureLanes([{ id: "now", title: "Now" }, { id: "drafts", title: "Drafts" }, { id: "done", title: "Done" }]).map((l) => l.id)).toEqual(["now"]);
  expect(suggestProjects("court", ["Harbour Garden", "School Courtyard"])).toEqual(["School Courtyard"]);
});

it("reads shortcuts on an Arabic keyboard", () => {
  expect(keyOf({ key: "ي", code: "KeyD" })).toBe("d");
  expect(keyOf({ key: "٢", code: "Digit2" })).toBe("2");
  expect(keyOf({ key: "D", code: "KeyD" })).toBe("d");
});
