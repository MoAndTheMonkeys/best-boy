import { expect, it } from "vitest";
import { type CardView, type Note, backText, counters, explainer, isParked, laneOf, matchesFocus, notesPrompt, unansweredNotes, urgency } from "../core/model";
import { parkChoices } from "./park";
import { type Entry, speakerOf, stamp, threadOf } from "./thread";
import { sourceLabel, sourceVerb } from "./useSource";

const now = new Date(2037, 11, 23, 9, 0);
const note = (id: string, minute: number, over: Partial<Note> = {}): Note => ({ id, ts: new Date(2037, 11, 23, 8, minute).toISOString(), text: id, images: [], by: "sweep", ...over });
const card = (over: Partial<CardView> = {}): CardView => ({
  id: "c",
  lane: "now",
  type: "task",
  title: "Card",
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
  since: now.toISOString(),
  ...over,
});
const shape = (entries: Entry[]): unknown[] => entries.map((e) => (e.replies.length ? [e.note.id, shape(e.replies)] : e.note.id));

it("parks a card in Later, out of the counts, until its time passes", () => {
  const until = new Date(2037, 11, 24, 9, 0);
  const c = card({ type: "decision", due: "2037-12-22", parkedUntil: until.toISOString() });
  const lanes = [{ id: "now", title: "Now" }];
  expect([isParked(c, now), laneOf(c, now), laneOf(c, now, lanes), urgency(c, now, now), matchesFocus(c, "decision", now, now)]).toEqual([true, "later", "now", null, false]);
  expect(counters([c], now, now)).toMatchObject({ open: 1, overdue: 0, today: 0 });
  expect([isParked(c, until), laneOf(c, until), urgency(c, until, now)]).toEqual([false, "now", "overdue"]);
  expect(laneOf({ ...c, done: true }, now)).toBe("done");
});

it("says when a parked card is back", () => {
  const back = (...at: [number, number, number, number]) => backText(card({ parkedUntil: new Date(...at).toISOString() }), now);
  expect(back(2037, 11, 23, 14)).toBe("Back 14:00");
  expect(back(2037, 11, 24, 9)).toBe("Back Thu 09:00");
  expect(back(2038, 0, 3, 9)).toBe("Back 3 Jan 09:00");
  expect(back(2037, 11, 22, 9)).toBeNull();
});

it("offers only park times that are still ahead", () => {
  const offered = (at: Date) => parkChoices(at, [5, 6]).map((x) => `${x.label} ${x.time}`);
  expect(offered(now)).toEqual(["This afternoon 14:00", "Tomorrow 09:00", "Next week Sun 09:00"]);
  expect(offered(new Date(2037, 11, 23, 14, 10))[0]).toBe("This afternoon 16:00");
  expect(offered(new Date(2037, 11, 23, 18))).toHaveLength(2);
  expect(parkChoices(now, [6, 0])[2].at).toEqual(new Date(2037, 11, 28, 9));
  expect(parkChoices(new Date(2037, 11, 27, 8), [5, 6])[2].at).toEqual(new Date(2038, 0, 3, 9));
});

it("nests replies under what they answer, three indents deep, and loses nothing", () => {
  const chain = ["a", "b", "c", "d", "e"].map((id, i, all) => note(id, i, i ? { re: all[i - 1] } : {}));
  expect(shape(threadOf([note("x", 9), ...chain].reverse()))).toEqual([["a", [["b", [["c", ["d", "e"]]]]]], "x"]);
  expect(shape(threadOf([note("orphan", 1, { re: "gone" }), note("p", 2, { re: "q" }), note("q", 3, { re: "p" })]))).toEqual(["orphan", ["p", ["q"]]]);
});

it("names who spoke, to whom and where", () => {
  expect(speakerOf(note("a", 1, { from: "Tom", to: "You", channel: "message" }))).toEqual({ kind: "person", name: "Tom", line: "Tom to you, message" });
  expect(speakerOf(note("a", 1, { from: "You", to: "Tom", channel: "email" })).line).toBe("You to Tom, email");
  expect([speakerOf(note("a", 1)).line, speakerOf(note("a", 1, { by: "me" })).line]).toEqual(["Assistant", "You"]);
  expect(stamp(new Date(2037, 11, 20, 20, 28).toISOString(), now)).toBe("20 Dec 20:28");
  expect(stamp(new Date(2036, 11, 20, 8, 5).toISOString(), now)).toBe("20 Dec 2036 08:05");
});

it("finds your notes that nobody has dealt with", () => {
  const mine = note("mine", 5, { by: "me" });
  const pending = (...notes: Note[]) => unansweredNotes(card({ notes })).map((n) => n.id);
  expect(pending(note("before", 1), mine)).toEqual(["mine"]);
  expect(pending(mine, note("after", 6))).toEqual([]);
  expect(pending(mine, note("reply with an older time", 1, { re: "mine" }))).toEqual([]);
  expect(pending(mine, note("later", 6), note("again", 7, { by: "me" }))).toEqual(["again"]);
  expect(unansweredNotes(card({ done: true, notes: [mine] }))).toEqual([]);
  expect(notesPrompt([card({ id: "k1", title: "First" }), card({ id: "k2", title: "Second" })])).toContain("1. First (Task ID k1)\n2. Second (Task ID k2)");
});

it("explains a tile by its next step, else the first sentence of its body", () => {
  expect(explainer(card({ next: "Reply to Tom", body: "Long story." }))).toBe("Reply to Tom");
  expect(explainer(card({ body: "1. Water the ferns. 2. Close the shed." }))).toBe("Water the ferns.");
  expect(explainer(card())).toBe("");
});

it("labels a source by what opens", () => {
  expect(["Garden/plan.md", "mail:m1@example.com", "https://www.example.com/x"].map(sourceLabel)).toEqual(["Open the file", "Open the email in your mail app", "Open example.com"]);
  expect(sourceVerb("https://other.example.com/bank.example")).toBe("Open other.example.com");
});

it("explains a task by its next step, else by the first sentence of its body", () => {
  expect(explainer({ next: " Call Nora. Then sign. ", body: "Other" })).toBe("Call Nora. Then sign.");
  expect(explainer({ body: "The **slot** is held until 9.30. Then it goes." })).toBe("The slot is held until 9.30.");
  expect(explainer({ body: "هل نسقي الزيتون؟ ننتظر المطر." })).toBe("هل نسقي الزيتون؟");
  expect(explainer({ body: "1. Call Nora about 2.5 minutes. Then sign.\n2. Rest" })).toBe("Call Nora about 2.5 minutes.");
  expect(explainer({})).toBe("");
});
