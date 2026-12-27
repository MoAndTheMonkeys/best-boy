import { describe, expect, it } from "vitest";
import { detailAt } from "./detail";
import { ANSWERS_H, type Branch, type Box, HUB, type MindLayout, type Rect, TASK_H, boundsOf, layoutMind, linkPath, overlaps } from "./layout";

const room = { w: 1150, h: 750 };
const branch = (name: string, count: number): Branch => ({
  id: `branch:${name}`,
  leaves: Array.from({ length: count }, (_, i) => ({ id: `${name}-${i}`, h: TASK_H + (i % 5 === 3 ? ANSWERS_H : 0) })),
});
const named = (counts: number[]) => counts.map((count, i) => branch(`project ${i}`, count));
const MIXED = [...named([2, 5, 1, 13, 3, 6, 2, 1, 4]), branch("حديقة الواحة", 3)];

const clashes = ({ boxes }: MindLayout) => boxes.flatMap((a, i) => boxes.slice(0, i).filter((b) => overlaps(a, b)).map((b) => `${a.id} and ${b.id}`));
const ids = (branches: Branch[]) => [HUB, ...branches.flatMap((b) => [b.id, ...b.leaves.map((l) => l.id)])];
const find = (made: MindLayout, id: string) => made.boxes.find((b) => b.id === id)!;
const scaleOf = (rects: Rect[]) => {
  const { w, h } = boundsOf(rects);
  return Math.min(room.w / w, room.h / h);
};

const boards: [string, Branch[]][] = [
  ["an empty board", []],
  ["one project", named([3])],
  ["ten projects, one Arabic and one far bigger", MIXED],
  ["twenty-five projects", named(Array.from({ length: 25 }, (_, i) => (i * 7) % 6))],
  ["one project with 200 tasks", named([200])],
];

describe("layoutMind", () => {
  it.each(boards)("draws %s outwards from the hub with nothing overlapping, the same way every time", (_, branches) => {
    const made = layoutMind(branches, room);
    expect(made.boxes.map((b) => b.id).sort()).toEqual(ids(branches).sort());
    expect(clashes(made)).toEqual([]);
    expect(layoutMind(branches, room)).toEqual(made);
    const hub = find(made, HUB);
    expect([hub.x + hub.w / 2, hub.y + hub.h / 2]).toEqual([0, 0]);
    for (const box of made.boxes) {
      if (!box.parent) continue;
      const parent = find(made, box.parent);
      if (box.side === "right") expect(box.x).toBeGreaterThan(parent.x + parent.w);
      else expect(box.x + box.w).toBeLessThan(parent.x);
    }
  });

  it("keeps the order it was given, down the left and then down the right", () => {
    const made = layoutMind(MIXED, room);
    const down = (list: Box[]) => [...list].sort((a, b) => a.x - b.x || a.y - b.y).map((b) => b.id);
    expect(down(made.boxes.filter((b) => b.parent === HUB))).toEqual(MIXED.map((b) => b.id));
    for (const { id, leaves } of MIXED) expect(down(made.boxes.filter((b) => b.parent === id))).toEqual(leaves.map((l) => l.id));
  });

  it("fits ten projects and 40 tasks at a size whose lines can be read", () => {
    expect(MIXED.flatMap((b) => b.leaves)).toHaveLength(40);
    const scale = scaleOf(layoutMind(MIXED, room).boxes);
    const { title, level } = detailAt(scale);
    expect(level).toBe("full");
    expect(title * scale).toBeGreaterThan(12);
  });

  it("keeps every project on its side when a card leaves or a project folds", () => {
    const { plan } = layoutMind(MIXED, room);
    const fewer = MIXED.map((b, i) => ({ ...b, leaves: i === 6 ? [] : b.leaves.slice(1) }));
    const made = layoutMind(fewer, room, {}, plan);
    expect(made.plan).toEqual(plan);
    expect(clashes(made)).toEqual([]);
  });

  it("leaves a dragged task where it was dropped and moves the others out of the way", () => {
    const tidy = layoutMind(MIXED, room);
    const from = find(tidy, "project 0-0");
    const onto = find(tidy, "project 1-1");
    const made = layoutMind(MIXED, room, { "project 0-0": { x: onto.x + 5 - from.x, y: onto.y + 5 - from.y } });
    expect(find(made, "project 0-0")).toMatchObject({ x: onto.x + 5, y: onto.y + 5, rest: { x: from.x, y: from.y } });
    expect(clashes(made)).toEqual([]);
  });

  it("carries the tasks of a dragged project along", () => {
    const tidy = layoutMind(MIXED, room);
    const made = layoutMind(MIXED, room, { "branch:project 6": { x: 40, y: 2000 } });
    for (const { id } of MIXED[6].leaves) expect(find(made, id)).toMatchObject({ x: find(tidy, id).x + 40, y: find(tidy, id).y + 2000 });
    expect(clashes(made)).toEqual([]);
  });

  it("never drops a block on the hub", () => {
    const tidy = layoutMind(MIXED, room);
    const task = find(tidy, "project 2-0");
    expect(clashes(layoutMind(MIXED, room, { "project 2-0": { x: -task.x, y: -task.y } }))).toEqual([]);
  });

  it("joins every block to its parent, from whichever side it was dragged to", () => {
    const parent = { x: 0, y: 0, w: 100, h: 40 };
    expect(linkPath(parent, { x: 200, y: 50, w: 80, h: 32 })).toBe("M100 20C150 20 150 66 200 66");
    expect(linkPath(parent, { x: -200, y: 50, w: 80, h: 32 })).toBe("M0 20C-60 20 -60 66 -120 66");
  });
});
