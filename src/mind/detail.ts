import { HEAD, TASK_H } from "./layout";

export type Level = "full" | "headline";

export interface Detail {
  level: Level;
  snug: boolean;
  title: number;
  small: number;
  name: number;
  nameLines: number;
  hair: number;
}

const ROOMY_FROM = 0.9;
const FULL_FROM = 0.6;
const READABLE = { title: 12.5, small: 12, name: 12.5 };
const FULL = { title: 14, small: 12.5, name: 14 };
const TALLEST = TASK_H * 0.78;
const NAME_LEADING = 1.12;
const HAIR = 1.5;
const STEP = 1.02;

const round = (value: number) => Math.round(value * 100) / 100;
const grown = (full: number, readable: number, step: number) => Math.min(TALLEST, Math.max(full, readable / step));

export function detailAt(scale: number): Detail {
  const step = STEP ** Math.floor(Math.log(scale) / Math.log(STEP) + 1e-9);
  const name = grown(FULL.name, READABLE.name, step);
  return {
    level: scale >= FULL_FROM ? "full" : "headline",
    snug: scale < ROOMY_FROM,
    title: round(grown(FULL.title, READABLE.title, step)),
    small: round(grown(FULL.small, READABLE.small, step)),
    name: round(name),
    nameLines: Math.max(1, Math.min(2, Math.floor((HEAD.h - 2) / (name * NAME_LEADING)))),
    hair: round(Math.max(HAIR, HAIR / step)),
  };
}
