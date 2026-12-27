import { type MouseEvent, type PointerEvent, type RefObject, useEffect, useMemo, useRef } from "react";
import { type Box, HUB, type Point, linkPath } from "./layout";
import type { CameraControl } from "./useCamera";

const THRESHOLD = 4;
const CONTROLS = "input, .check, .answer, .mind-island";

interface Session {
  from: Point;
  last: Point;
  id: string | null;
  lifted: ReturnType<typeof lift> | null;
  moving: boolean;
}

function lift(layer: HTMLElement, id: string, boxes: () => Map<string, Box>) {
  const find = (attribute: string, of: string) => layer.querySelector<HTMLElement | SVGPathElement>(`[${attribute}="${CSS.escape(of)}"]`);
  const children = [...boxes().values()].filter((b) => b.parent === id);
  const nodes = [id, ...children.map((b) => b.id)].map((of) => ({ of, el: find("data-box", of) }));
  const ribs = children.map((b) => find("data-link", b.id));
  const stem = find("data-link", id);
  const put = (dx: number, dy: number) => {
    const now = boxes();
    for (const { of, el } of nodes) {
      const box = now.get(of);
      if (box && el) el.style.transform = `translate(${box.x + dx}px, ${box.y + dy}px)`;
    }
    const box = now.get(id);
    const parent = box?.parent && now.get(box.parent);
    if (box && parent) stem?.setAttribute("d", linkPath(parent, { ...box, x: box.x + dx, y: box.y + dy }));
  };
  nodes[0].el?.setAttribute("data-dragging", "");
  return {
    move(dx: number, dy: number) {
      put(dx, dy);
      for (const rib of ribs) rib?.setAttribute("transform", `translate(${dx} ${dy})`);
    },
    putBack() {
      put(0, 0);
      for (const rib of ribs) rib?.removeAttribute("transform");
      nodes[0].el?.removeAttribute("data-dragging");
    },
  };
}

export function useDrag(layer: RefObject<HTMLDivElement | null>, boxes: Map<string, Box>, camera: CameraControl, onDrop: (id: string, shift: Point) => void) {
  const session = useRef<Session | null>(null);
  const swallow = useRef(false);
  const current = useRef(boxes);
  useEffect(() => {
    current.current = boxes;
  }, [boxes]);

  return useMemo(() => {
    const shiftOf = (s: Session, e: PointerEvent) => ({ x: (e.clientX - s.from.x) / camera.scale(), y: (e.clientY - s.from.y) / camera.scale() });
    const end = (e: PointerEvent<HTMLDivElement>, drop: boolean) => {
      const s = session.current;
      session.current = null;
      delete e.currentTarget.dataset.panning;
      if (!s?.moving) return;
      swallow.current = drop;
      setTimeout(() => (swallow.current = false), 0);
      s.lifted?.putBack();
      if (s.id && drop) onDrop(s.id, shiftOf(s, e));
    };
    return {
      onPointerDown(e: PointerEvent<HTMLDivElement>) {
        const target = e.target as Element;
        if (e.button > 1 || !e.isPrimary || target.closest(CONTROLS)) return;
        const id = e.button === 0 ? target.closest<HTMLElement>("[data-box]")?.dataset.box : undefined;
        const at = { x: e.clientX, y: e.clientY };
        session.current = { from: at, last: at, id: id && id !== HUB ? id : null, lifted: null, moving: false };
      },
      onPointerMove(e: PointerEvent<HTMLDivElement>) {
        const s = session.current;
        if (!s) return;
        if (!e.buttons) return end(e, false);
        if (!s.moving) {
          if (Math.hypot(e.clientX - s.from.x, e.clientY - s.from.y) < THRESHOLD) return;
          s.moving = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          if (s.id && layer.current) s.lifted = lift(layer.current, s.id, () => current.current);
          else e.currentTarget.dataset.panning = "";
        }
        if (s.lifted) {
          const shift = shiftOf(s, e);
          s.lifted.move(shift.x, shift.y);
        } else camera.pan(e.clientX - s.last.x, e.clientY - s.last.y);
        s.last = { x: e.clientX, y: e.clientY };
      },
      onPointerUp: (e: PointerEvent<HTMLDivElement>) => end(e, true),
      onPointerCancel: (e: PointerEvent<HTMLDivElement>) => end(e, false),
      onClickCapture(e: MouseEvent<HTMLDivElement>) {
        if (!swallow.current) return;
        swallow.current = false;
        e.stopPropagation();
        e.preventDefault();
      },
    };
  }, [layer, camera, onDrop]);
}
