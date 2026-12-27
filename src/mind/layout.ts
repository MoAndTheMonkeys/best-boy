import { clamp } from "../core/pointer";

export interface Point {
  x: number;
  y: number;
}

export interface Room {
  w: number;
  h: number;
}

export interface Rect extends Point, Room {}

export interface Leaf {
  id: string;
  h: number;
}

export interface Branch {
  id: string;
  leaves: Leaf[];
}

export type Side = "left" | "right";

export interface Box extends Rect {
  id: string;
  parent: string | null;
  side: Side;
  rest?: Point;
}

export interface Plan {
  sides: Record<string, Side>;
  taskW: number;
}

export interface MindLayout {
  boxes: Box[];
  plan: Plan;
}

export type Pins = Record<string, Point>;

export const HUB = "hub:you";
export const HUB_SIZE = { w: 116, h: 56 };
export const HEAD = { w: 156, h: 40 };
export const TASK_H = 32;
export const ANSWERS_H = 34;

const STEM = 56;
const TWIG = 34;
const TASK_GAP = 3;
const BRANCH_GAP = 16;
const TASK_W = { min: 240, max: 440 };
const COMFORTABLE = 0.85;
const SPARE = 1;

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const spaced = (values: number[], gap: number) => sum(values) + gap * Math.max(0, values.length - 1);
const heightOf = ({ leaves }: Branch) => Math.max(HEAD.h, spaced(leaves.map((leaf) => leaf.h), TASK_GAP));
const columnOf = (branches: Branch[]) => spaced(branches.map(heightOf), BRANCH_GAP);

function split(branches: Branch[]): Record<string, Side> {
  let best = { cut: 0, tallest: Infinity };
  for (let cut = 0; cut <= branches.length; cut++) {
    const tallest = Math.max(columnOf(branches.slice(0, cut)), columnOf(branches.slice(cut)));
    if (tallest < best.tallest) best = { cut, tallest };
  }
  return Object.fromEntries(branches.map((branch, i) => [branch.id, i < best.cut ? "left" : "right"]));
}

function widthFor(sides: Branch[][], room: Room): number {
  const tallest = Math.max(HUB_SIZE.h, ...sides.map(columnOf));
  const across = room.w / Math.min(COMFORTABLE, room.h / tallest);
  const used = Math.max(1, sides.filter((side) => side.length).length);
  return Math.round(clamp((across - HUB_SIZE.w) / used - STEM - HEAD.w - TWIG, TASK_W.min, TASK_W.max));
}

function place(branches: Branch[], side: Side, taskW: number): Box[] {
  const boxes: Box[] = [];
  const outward = (from: number, w: number) => (side === "right" ? from : -from - w);
  let top = -columnOf(branches) / 2;
  for (const branch of branches) {
    const h = heightOf(branch);
    const start = HUB_SIZE.w / 2 + STEM;
    boxes.push({ id: branch.id, parent: HUB, side, x: outward(start, HEAD.w), y: top + (h - HEAD.h) / 2, ...HEAD });
    let y = top + (h - spaced(branch.leaves.map((leaf) => leaf.h), TASK_GAP)) / 2;
    for (const leaf of branch.leaves) {
      boxes.push({ id: leaf.id, parent: branch.id, side, x: outward(start + HEAD.w + TWIG, taskW), y, w: taskW, h: leaf.h });
      y += leaf.h + TASK_GAP;
    }
    top += h + BRANCH_GAP;
  }
  return boxes;
}

export const overlaps = (a: Rect, b: Rect, gap = 0) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

function movePinned(boxes: Box[], pins: Pins): Box[] {
  const still = { x: 0, y: 0 };
  return boxes.map((box) => {
    const carried = pins[box.parent!] ?? still;
    const own = pins[box.id] ?? still;
    const rest = { x: box.x + carried.x, y: box.y + carried.y };
    return { ...box, rest, x: rest.x + own.x, y: rest.y + own.y };
  });
}

function separate(hub: Box, boxes: Box[], pins: Pins): Box[] {
  const taken: Box[] = [hub];
  const settled = new Map<string, Box>();
  const clear = (box: Box) => !taken.some((other) => overlaps(box, other, SPARE));
  const keep = (box: Box) => {
    taken.push(box);
    settled.set(box.id, box);
  };
  const nudge = (box: Box) => {
    if (clear(box)) return keep(box);
    const spots = taken
      .filter((other) => box.x < other.x + other.w + SPARE && other.x < box.x + box.w + SPARE)
      .flatMap((other) => [other.y - box.h - TASK_GAP, other.y + other.h + TASK_GAP])
      .sort((a, b) => Math.abs(a - box.y) - Math.abs(b - box.y));
    const y = spots.find((spot) => clear({ ...box, y: spot }));
    keep({ ...box, y: y ?? Math.max(...taken.map((other) => other.y + other.h)) + TASK_GAP });
  };
  boxes.filter((box) => pins[box.id]).forEach(nudge);
  const crowded = boxes.filter((box) => {
    if (pins[box.id]) return false;
    if (!clear(box)) return true;
    keep(box);
    return false;
  });
  crowded.forEach(nudge);
  return boxes.map((box) => settled.get(box.id)!);
}

export function layoutMind(branches: Branch[], room: Room, pins: Pins = {}, kept?: Plan): MindLayout {
  const known = kept && branches.some((branch) => branch.id in kept.sides) ? kept : null;
  const sides = known ? Object.fromEntries(branches.map(({ id }) => [id, known.sides[id] ?? "right"] as const)) : split(branches);
  const left = branches.filter(({ id }) => sides[id] === "left");
  const right = branches.filter(({ id }) => sides[id] === "right");
  const taskW = known?.taskW ?? widthFor([left, right], room);
  const hub: Box = { id: HUB, parent: null, side: "right", x: -HUB_SIZE.w / 2, y: -HUB_SIZE.h / 2, ...HUB_SIZE };
  const tidy = [...place(left, "left", taskW), ...place(right, "right", taskW)];
  const touched = tidy.some((box) => pins[box.id]);
  const boxes = touched ? separate(hub, movePinned(tidy, pins), pins) : tidy;
  return { boxes: [hub, ...boxes], plan: { sides, taskW } };
}

export function boundsOf(boxes: Rect[]): Rect {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}

const round = (value: number) => Math.round(value * 10) / 10;

export function linkPath(parent: Rect, child: Rect): string {
  const outward = child.x + child.w / 2 >= parent.x + parent.w / 2;
  const from = { x: outward ? parent.x + parent.w : parent.x, y: parent.y + parent.h / 2 };
  const to = { x: outward ? child.x : child.x + child.w, y: child.y + Math.min(child.h, HEAD.h) / 2 };
  const middle = round((from.x + to.x) / 2);
  return `M${round(from.x)} ${round(from.y)}C${middle} ${round(from.y)} ${middle} ${round(to.y)} ${round(to.x)} ${round(to.y)}`;
}
