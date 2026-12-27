import { expect, it } from "vitest";
import { beside, inWindow } from "./place";

const point = (x: number, y: number) => ({ left: x, right: x, top: y, bottom: y });
const view = { w: 1100, h: 700 };
const card = { w: 420, h: 540 };

it("opens to the right of the press, or to the left when the right has no room", () => {
  expect(beside(point(200, 100), card, view)).toMatchObject({ x: 210, y: 72, origin: "left 28px" });
  expect(beside(point(1000, 100), card, view)).toMatchObject({ x: 570, origin: "right 28px" });
});

it("rises to stay above the bottom edge and points back at the press", () => {
  expect(beside(point(200, 680), card, view)).toMatchObject({ y: 148, origin: "left 532px" });
});

it("centres a panel that fits on neither side", () => {
  expect(beside(point(550, 40), { w: 720, h: 400 }, view)).toMatchObject({ x: 190, y: 12, origin: "center 28px" });
  expect(beside({ left: 0, right: 1100, top: 0, bottom: 700 }, card, view)).toMatchObject({ x: 340, y: 12 });
});

it("keeps the top left corner reachable in a window smaller than the panel", () => {
  expect(inWindow({ x: -50, y: 900 }, card, { w: 300, h: 300 })).toEqual({ x: 12, y: 12 });
});
