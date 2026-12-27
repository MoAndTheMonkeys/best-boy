import { type Point, clamp } from "./pointer";

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Size {
  w: number;
  h: number;
}

const MARGIN = 12;
const GAP = 10;
const RISE = 28;
const TUCK = 4;

export function inWindow(at: Point, size: Size, view: Size): Point {
  return {
    x: clamp(at.x, MARGIN, Math.max(MARGIN, view.w - size.w - MARGIN)),
    y: clamp(at.y, MARGIN, Math.max(MARGIN, view.h - size.h - MARGIN)),
  };
}

export function beside(anchor: Rect, size: Size, view: Size): Point & { origin: string } {
  const right = anchor.right + GAP;
  const left = anchor.left - GAP - size.w;
  const fitsRight = right + size.w <= view.w - MARGIN;
  const fitsLeft = left >= MARGIN;
  const x = fitsRight ? right : fitsLeft ? left : (view.w - size.w) / 2;
  const at = inWindow({ x, y: anchor.top - RISE }, size, view);
  const side = fitsRight ? "left" : fitsLeft ? "right" : "center";
  return { ...at, origin: `${side} ${clamp(anchor.top - at.y, 0, size.h)}px` };
}

export function under(anchor: Rect, size: Size, view: Size): Point & { origin: string } {
  const below = anchor.bottom + TUCK;
  const fits = below + size.h <= view.h - MARGIN;
  const at = inWindow({ x: anchor.left, y: fits ? below : anchor.top - TUCK - size.h }, size, view);
  return { ...at, origin: `${clamp(anchor.left - at.x, 0, size.w)}px ${fits ? "top" : "bottom"}` };
}
