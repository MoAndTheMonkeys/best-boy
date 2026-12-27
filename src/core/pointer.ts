import type { PointerEvent as ReactPointerEvent } from "react";

export interface Point {
  x: number;
  y: number;
}

export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

export function track(e: ReactPointerEvent, move: (dx: number, dy: number) => void, end: () => void = () => undefined) {
  if (e.button !== 0) return;
  const { clientX, clientY } = e;
  let moved = false;
  const onMove = (next: PointerEvent) => {
    const dx = next.clientX - clientX;
    const dy = next.clientY - clientY;
    moved ||= Math.abs(dx) + Math.abs(dy) > 3;
    if (moved) move(dx, dy);
  };
  const onUp = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    if (moved) end();
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
}
