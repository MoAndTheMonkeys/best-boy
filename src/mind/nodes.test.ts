import { expect, it } from "vitest";
import type { Board, CardView } from "../core/model";
import { ANSWERS_H } from "./layout";
import { branchesOf } from "./nodes";

const now = new Date(2037, 11, 23, 9);
const board: Board = { generatedAt: now.toISOString(), lanes: [{ id: "now", title: "Now" }, { id: "waiting", title: "Waiting on others" }] };
const card = (id: string, more: Partial<CardView> = {}): CardView => ({
  id, lane: "now", type: "task", title: id, tags: [], answers: [], attachments: [], done: false, doneAt: null, answer: null, notes: [], editedByMe: false, send: { kind: "none" }, proposed: false, since: "", ...more,
});

it("says when a task is due and how late a project runs", () => {
  const cards = [
    card("late", { project: "A", due: "2037-12-20" }),
    card("wait", { project: "A", lane: "waiting", due: "2037-12-24" }),
    card("fresh", { proposed: true, due: "2037-12-23T15:30" }),
    card("closed", { project: "A", done: true }),
  ];
  const [a, none] = branchesOf(cards, "project", board, now, now);
  expect([a.title, a.overdue, none.title]).toEqual(["A", 1, "No project"]);
  expect(a.leaves[0].urgent).toBe("overdue");
  expect(a.leaves[1].due).toMatch(/24/);
  expect(none.leaves[0]).toMatchObject({ due: "Today" });
  expect(none.leaves[0].time).toMatch(/3:30|15:30/);
});

it("gives an open decision room for its answers and names the project outside the project view", () => {
  const cards = [card("ask", { project: "A", type: "decision", answers: ["Yes", "No", "Hold", "Later"] }), card("plain", { project: "A" })];
  const [{ leaves }] = branchesOf(cards, "lane", board, now, now);
  expect(leaves[0].h - leaves[1].h).toBe(ANSWERS_H);
  expect(leaves[1].project).toBe("A");
});
