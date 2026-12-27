import { expect, it } from "vitest";
import type { DoneItem } from "../core/backend";
import { byDay, closedByWeek, dayName, searchable } from "./record";

const now = new Date(2037, 11, 22, 9, 0);
const item = (at: string, more: Partial<DoneItem> = {}): DoneItem => ({
  id: at, at, title: "Plan sent", body: null, project: null, kind: "done", answer: null, due: null, onTime: null, since: null, notes: [], images: [], source: "app", ...more,
});

it("counts closed work in rolling seven-day weeks, newest first", () => {
  const weeks = closedByWeek(["2037-12-22", "2037-12-16", "2037-12-15", "2037-12-09", "2037-12-08", "2037-01-01"].map((at) => item(at)), now);
  expect(weeks).toHaveLength(12);
  expect(weeks.slice(0, 3)).toEqual([2, 2, 1]);
  expect(weeks.reduce((a, b) => a + b)).toBe(5);
});

it("groups dated and timed work under one local day, newest day first", () => {
  const timed = new Date(2037, 11, 21, 23, 30).toISOString();
  const days = byDay([item("2037-12-20"), item(timed), item("2037-12-21")]);
  expect(days.map((d) => d.items.length)).toEqual([2, 1]);
  expect(days.map((d) => dayName(d.day, now))[0]).toBe("Yesterday");
  expect(dayName(new Date(2036, 11, 22), now)).toContain("2036");
});

it("finds work by its decision, project and notes", () => {
  const text = searchable(item("2037-12-22", { answer: "Grapes", project: "Harbour Garden", notes: [{ id: "n1", ts: "", text: "Two pots, both labelled", images: [], by: "me" }] }));
  for (const word of ["grapes", "harbour", "labelled"]) expect(text).toContain(word);
});
