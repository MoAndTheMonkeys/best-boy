import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from "react";

const START_PX = 6;
const EDGE_PX = 48;
const EDGE_STEP = 14;

export interface LaneDrag {
  card: string;
  from: string;
  over: string | null;
}

const laneAt = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-lane]")?.dataset.lane ?? null;

function makeGhost(tile: HTMLElement) {
  const ghost = tile.cloneNode(true) as HTMLElement;
  delete ghost.dataset.card;
  ghost.classList.add("ghost");
  ghost.inert = true;
  ghost.style.width = `${tile.offsetWidth}px`;
  document.body.append(ghost);
  return ghost;
}

function swallowNextClick() {
  const swallow = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener("click", swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", swallow, true));
}

export function useLaneDrag(drop: (card: string, lane: string) => void) {
  const [drag, setDrag] = useState<LaneDrag | null>(null);
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => () => cancel.current?.(), []);

  const start = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const pressed = e.target as Element;
      const tile = pressed.closest<HTMLElement>("[data-card]");
      const from = tile?.closest<HTMLElement>("[data-lane]")?.dataset.lane;
      const card = tile?.dataset.card;
      if (!tile || !from || !card || e.button !== 0 || e.pointerType === "touch" || pressed.closest("label, .answers, [data-fixed]")) return;

      const lanes = e.currentTarget;
      const box = tile.getBoundingClientRect();
      const origin = { x: e.clientX, y: e.clientY };
      const listening = new AbortController();
      let ghost: HTMLElement | null = null;
      let over: string | null = null;

      const end = () => {
        listening.abort();
        ghost?.remove();
        cancel.current = null;
        setDrag(null);
      };
      cancel.current = end;

      const move = (ev: PointerEvent) => {
        if (!ev.buttons) return end();
        const dx = ev.clientX - origin.x;
        const dy = ev.clientY - origin.y;
        if (!ghost && Math.hypot(dx, dy) < START_PX) return;
        const lane = laneAt(ev.clientX, ev.clientY);
        if (!ghost || lane !== over) setDrag({ card, from, over: lane });
        over = lane;
        ghost ??= makeGhost(tile);
        ghost.style.transform = `translate(${box.left + dx}px, ${box.top + dy}px)`;
        const edges = lanes.getBoundingClientRect();
        if (ev.clientX > edges.right - EDGE_PX) lanes.scrollLeft += EDGE_STEP;
        else if (ev.clientX < edges.left + EDGE_PX) lanes.scrollLeft -= EDGE_STEP;
      };
      const release = () => {
        const moved = !!ghost;
        end();
        if (!moved) return;
        swallowNextClick();
        if (over && over !== from) drop(card, over);
      };
      const escape = (ev: KeyboardEvent) => {
        if (ev.key !== "Escape" || !ghost) return;
        ev.preventDefault();
        ev.stopPropagation();
        end();
        window.addEventListener("pointerup", swallowNextClick, { once: true });
      };

      const { signal } = listening;
      window.addEventListener("pointermove", move, { signal });
      window.addEventListener("pointerup", release, { signal });
      window.addEventListener("pointercancel", end, { signal });
      window.addEventListener("blur", end, { signal });
      window.addEventListener("keydown", escape, { signal, capture: true });
    },
    [drop],
  );

  return { drag, start };
}
