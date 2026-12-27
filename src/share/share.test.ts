import { expect, test } from "vitest";
import type { CardView } from "../core/model";
import { changedSince, choicesOf, firstPick, sharedCard } from "./share";

const SECRET = "SECRET";
const card: CardView = {
  id: "c1",
  lane: "now",
  type: "task",
  title: "Review the plan",
  body: `${SECRET} body`,
  project: "Harbour Garden",
  tags: [{ text: `${SECRET} tag`, tone: "red" }],
  answers: [],
  due: "2037-12-24",
  source: `${SECRET} source`,
  draft: { channel: "email", to: [`${SECRET}@example.com`], cc: [], subject: SECRET, text: SECRET, author: "me" },
  attachments: [`${SECRET}.png`],
  done: false,
  doneAt: null,
  answer: null,
  notes: [
    { id: "n1", ts: "2037-12-22T08:00:00Z", text: "Plan is up", images: [`${SECRET}.png`], by: "assistant", from: `Nora <${SECRET}@example.com>`, to: SECRET, link: SECRET },
    { id: "n2", ts: "2037-12-22T09:00:00Z", text: `${SECRET} price`, images: [], by: "me" },
    { id: "n3", ts: "2037-12-22T10:00:00Z", text: "Second layout", images: [], by: "me", re: "n2" },
  ],
  brief: { what: "Notes on v3", why: `${SECRET} why`, who: `${SECRET} who`, stake: `${SECRET} stake`, when: `${SECRET} when` },
  next: "Read v3",
  link: `Letters/${SECRET}.md`,
  priority: "High",
  editedByMe: false,
  send: { kind: "handed", at: SECRET, detail: SECRET },
  proposed: false,
  since: "2037-12-20",
};

test("a first share carries the title, next step, date and what is needed, and nothing private", () => {
  const shared = sharedCard(card, firstPick(card), "Maya");
  expect(shared).toEqual({
    origin: "c1",
    kind: "task",
    title: "Review the plan",
    project: "Harbour Garden",
    priority: "High",
    next: "Read v3",
    due: "2037-12-24",
    brief: { what: "Notes on v3" },
    story: [],
  });
});

test("a chosen story entry goes without its images, recipient, link or the unshared entry it answers", () => {
  const shared = sharedCard(card, { ...firstPick(card), entries: ["n1", "n3"] }, "Maya");
  expect(JSON.stringify(shared)).not.toContain(SECRET);
  expect(shared.story).toEqual([
    { id: "n1", at: "2037-12-22T08:00:00Z", from: "Nora", text: "Plan is up" },
    { id: "n3", at: "2037-12-22T10:00:00Z", from: "Maya", text: "Second layout" },
  ]);
});

test("a writer known only by an address is shared without it", () => {
  const writers = ["price@example.com", "<price@example.com>", "price@example.com <price@example.com>", "Nora (price@example.com)", "Nora <price@example.com>", "Nora"];
  const notes = writers.map((from, i) => ({ ...card.notes[0], id: `w${i}`, from }));
  const { story } = sharedCard({ ...card, notes }, { ...firstPick(card), entries: notes.map((n) => n.id) }, "Maya");
  const nameless = "Sender without a name";
  expect(story.map((entry) => entry.from)).toEqual([nameless, nameless, nameless, nameless, "Nora", "Nora"]);
});

test("a private file path is never offered as a link, and a web link is", () => {
  expect(choicesOf(card).map((c) => c.id)).not.toContain("link");
  expect(choicesOf({ ...card, link: "https://example.com/plan" }).map((c) => c.id)).toContain("link");
});

test("the title others see can differ from the private one", () => {
  expect(sharedCard({ ...card, title: `${SECRET} deal` }, { ...firstPick(card), title: "Plan notes" }, "Maya").title).toBe("Plan notes");
});

test("a later private edit is named, never sent by itself", () => {
  const pick = firstPick(card);
  const before = sharedCard(card, pick, "Maya");
  expect(changedSince(before, sharedCard({ ...card, body: "New private text" }, pick, "Maya"))).toEqual([]);
  expect(changedSince(before, sharedCard({ ...card, next: "Read v4", due: "2037-12-26" }, pick, "Maya"))).toEqual(["Next step", "Due date"]);
});
