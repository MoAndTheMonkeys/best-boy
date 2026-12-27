import { describe, expect, test } from "vitest";
import type { CardView } from "../core/model";
import { makeEvent } from "../core/model";
import { asSeenBy, newsOf, sharedWith } from "./Sharing";
import { forServer, othersWhoSee, sharedIn, teamNotes } from "./sent";
import { changedSince, firstPick, sharedCard } from "./share";
import { type Snapshot, type TeamCard, commandOf, toCard, whoSees } from "./team";

const maya = { id: "m", name: "Maya" };
const nora = { id: "n", name: "Nora" };
const mine: CardView = {
  id: "c1", lane: "now", type: "task", title: "Review the plan", body: "Private text", project: "Harbour Garden", tags: [], answers: [], due: "2037-12-24", attachments: [],
  done: false, doneAt: null, answer: null, brief: { what: "Notes on v3", why: "", who: "", stake: "", when: "" }, next: "Read v3", priority: "High", editedByMe: false, send: { kind: "none" }, proposed: false, since: "2037-12-20",
  notes: [
    { id: "n1", ts: "2037-12-22T08:00:00Z", text: "Plan is up", images: [], by: "assistant", from: "Nora" },
    { id: "n2", ts: "2037-12-22T09:00:00Z", text: "Second layout", images: [], by: "me", re: "n1" },
  ],
};
const sent = sharedCard(mine, { ...firstPick(mine), entries: ["n1", "n2"] }, maya.name);

function onServer(change: Partial<TeamCard> = {}): TeamCard {
  const { story, ...card } = forServer(sent, maya.name);
  return {
    id: "t1", revision: 1, lane: "now", steward: maya, assignee: nora, audience: "named", readers: [], created: "2037-12-22T10:00:00Z", rights: "all", ...card, answers: card.answers ?? [],
    story: story.map((entry) => ({ ...entry, at: entry.at.replace("Z", "+00:00"), by: maya, shared: true })),
    ...change,
  };
}
const snapshot = (...cards: TeamCard[]): Snapshot => ({ change: "1", role: "member", projects: [], people: [], asking: [], cards });

describe("what the desktop reads back from the server", () => {
  test("a card just shared reads back as exactly what was sent", () => {
    const [shared] = sharedIn("team", snapshot(onServer()), maya);
    expect(changedSince(shared.sent, sharedCard(mine, shared.pick, maya.name))).toEqual([]);
    expect(changedSince(shared.sent, sharedCard({ ...mine, next: "Read v4" }, shared.pick, maya.name))).toEqual(["Next step"]);
  });

  test("a card from someone else, or without a desktop card behind it, is not one of mine", () => {
    expect(sharedIn("team", snapshot(onServer({ steward: nora }), onServer({ origin: undefined })), maya)).toEqual([]);
  });

  test("a teammate's note is news and never counts as a change to what I shared", () => {
    const live = onServer({ lane: "review", answer: "Yes" });
    live.story.push({ id: "x", by: nora, at: "2037-12-22T11:00:00Z", text: "Done, look again" });
    const [shared] = sharedIn("team", snapshot(live), maya);
    expect(teamNotes(live).map((entry) => entry.id)).toEqual(["x"]);
    expect(changedSince(shared.sent, sharedCard(mine, shared.pick, maya.name))).toEqual([]);
    expect(newsOf(shared, maya.id)).toBe("Nora says it is ready to review · Answered: Yes · 1 note from the team");
  });

  test("everyone who can see the card is named, and nobody is named when the person has left", () => {
    const people = [{ ...maya, role: "member" as const }, { ...nora, role: "lead" as const }, { id: "l", name: "Lina", role: "member" as const }];
    const [wide] = sharedIn("team", { ...snapshot(onServer({ audience: "team" })), people }, maya);
    expect(sharedWith(wide)).toBe("Shared with Nora and Lina");
    const [left] = sharedIn("team", { ...snapshot(onServer({ assignee: undefined })), people: [people[0]] }, maya);
    expect(sharedWith(left)).toBe("Nobody sees this now");
  });

  test("the preview names the person who had the card when they keep seeing it", () => {
    const people = [{ ...maya, role: "lead" as const }, { ...nora, role: "member" as const }, { id: "s", name: "Sami", role: "member" as const }, { id: "g", name: "Lina", role: "guest" as const }];
    const projects = [{ id: "p", name: "Harbour Garden", people: ["n", "g"] }];
    const others = (change: Partial<TeamCard>, project = "Harbour Garden", person = "s") => {
      const [shared] = sharedIn("team", { ...snapshot(onServer(change)), people, projects }, maya);
      return othersWhoSee(shared, project, person).map((p) => p.name);
    };
    expect([others({ audience: "project" }), others({ audience: "team" }), others({ audience: "named" })]).toEqual([["Nora"], ["Nora"], []]);
    expect(others({ audience: "team", assignee: { id: "g", name: "Lina" } })).toEqual(["Nora"]);
    expect(others({ audience: "project", readers: [{ id: "g", name: "Lina" }] }, "Another project")).toEqual(["Lina"]);
    expect(others({ audience: "project" }, "harbour garden")).toEqual(["Nora"]);
    expect(others({ audience: "team" }, "Harbour Garden", "n")).toEqual(["Sami"]);
  });

  test("giving a shared card to someone else previews the team's notes, progress and answer they will also get", () => {
    const live = onServer({ lane: "done", answer: "No" });
    live.story.push({ id: "x", by: nora, at: "2037-12-22T11:00:00Z", text: "Between us" });
    const seen = asSeenBy(sent, { id: "s", name: "Sami", role: "member" }, { ...maya, role: "member" }, live);
    expect([seen.done, seen.answer, seen.notes.map((n) => n.text)]).toEqual([true, "No", ["Plan is up", "Second layout", "Between us"]]);
  });

  test("someone else's words keep their name and mine carry none", () => {
    expect(forServer(sent, maya.name).story.map((entry) => entry.said)).toEqual(["Nora", undefined]);
  });
});

describe("a team card on the shared screens", () => {
  test("only my own notes can be edited, and the other person is shown", () => {
    const card = toCard(onServer({ rights: "work" }), nora.id);
    expect([card.with, card.rights, card.notes.map((n) => n.from)]).toEqual(["Maya", "work", ["Nora", "Maya"]]);
    expect(toCard(onServer(), maya.id).with).toBe("Nora");
  });

  test("each press on the board becomes one command, and a desktop-only one is refused", () => {
    const live = onServer();
    const card = toCard(live, maya.id);
    expect(commandOf(makeEvent(card, "move", "review"), live)).toEqual({ name: "editCard", args: { cardId: "t1", revision: 1, patch: { lane: "review" } } });
    expect(commandOf(makeEvent(card, "note", "Hi"), live)).toEqual({ name: "addNote", args: { cardId: "t1", text: "Hi" } });
    expect(() => commandOf(makeEvent(card, "handed", "x"), live)).toThrow("Not available");
    expect(() => commandOf(makeEvent(card, "done"), undefined)).toThrow("no longer shared");
  });

  test("a guest is never counted in a project or the whole team, only by name", () => {
    const people = [{ ...maya, role: "lead" as const }, { ...nora, role: "member" as const }, { id: "g", name: "Sami", role: "guest" as const }];
    const project = { id: "p", name: "P", people: ["n", "g"] };
    const names = (audience: "named" | "project" | "team", readers: string[] = []) => whoSees({ audience, readers }, "m", project, people).map((p) => p.id);
    expect([names("named"), names("project"), names("team"), names("named", ["g"])]).toEqual([["m"], ["m", "n"], ["m", "n"], ["m", "g"]]);
  });
});
