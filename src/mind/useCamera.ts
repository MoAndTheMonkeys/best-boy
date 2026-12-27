import { type RefObject, useCallback, useEffect, useMemo, useRef } from "react";
import { detailAt } from "./detail";
import { type Point, type Rect } from "./layout";

interface Camera extends Point {
  k: number;
}

interface GestureEvent extends UIEvent {
  scale: number;
  clientX: number;
  clientY: number;
}

export const WHOLE = "whole";

const ZOOM = { min: 0.1, max: 2.5, step: 1.25, fit: 1.1, read: 0.9 };
const EDGE = 18;
const DOCK = 64;
const GRID = 22;
const GLIDE_MS = 240;

let left: { view: string; camera: Camera; held: string | null } | null = null;

const between = (low: number, value: number, high: number) => Math.min(high, Math.max(low, value));

function whole(bounds: Rect, w: number, h: number): Camera {
  const k = between(ZOOM.min, Math.min((w - EDGE * 2) / bounds.w, (h - EDGE * 2) / bounds.h), ZOOM.fit);
  return { k, x: w / 2 - (bounds.x + bounds.w / 2) * k, y: h / 2 - (bounds.y + bounds.h / 2) * k };
}

function reading(bounds: Rect, w: number, h: number): Camera {
  const k = between(ZOOM.read, Math.min((w - EDGE * 2) / bounds.w, (h - DOCK - EDGE) / bounds.h), ZOOM.fit);
  const wide = bounds.w * k > w - EDGE * 2;
  return { k, x: wide ? EDGE - bounds.x * k : w / 2 - (bounds.x + bounds.w / 2) * k, y: Math.max(DOCK, (h - bounds.h * k) / 2) - bounds.y * k };
}

export function useCamera(stage: RefObject<HTMLDivElement | null>, layer: RefObject<HTMLDivElement | null>, zoomLabel: RefObject<HTMLElement | null>) {
  const now = useRef<Camera>({ x: 0, y: 0, k: 1 });
  const held = useRef<string | null>(null);
  const drawn = useRef("");
  const frame = useRef(0);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);

  const show = useCallback(
    (next: Camera) => {
      now.current = next;
      const { x, y, k } = next;
      if (!stage.current || !layer.current) return;
      let grid = GRID * k;
      while (grid < GRID * 0.7) grid *= 2;
      layer.current.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
      layer.current.dataset.moving = "";
      stage.current.style.backgroundPosition = `${x}px ${y}px`;
      stage.current.style.backgroundSize = `${grid}px ${grid}px`;
      const sizes = detailAt(k);
      const detail = Object.values(sizes).join(" ");
      if (drawn.current !== detail) {
        drawn.current = detail;
        stage.current.dataset.detail = sizes.level;
        stage.current.toggleAttribute("data-snug", sizes.snug);
        stage.current.style.setProperty("--small", `${sizes.small}px`);
        stage.current.style.setProperty("--title", `${sizes.title}px`);
        stage.current.style.setProperty("--name", `${sizes.name}px`);
        stage.current.style.setProperty("--name-lines", String(sizes.nameLines));
        stage.current.style.setProperty("--hair", `${sizes.hair}px`);
      }
      if (zoomLabel.current) zoomLabel.current.textContent = `${Math.round(k * 100)}%`;
      clearTimeout(settle.current);
      settle.current = setTimeout(() => delete layer.current?.dataset.moving, 160);
    },
    [stage, layer, zoomLabel],
  );

  const camera = useMemo(() => {
    const stop = () => cancelAnimationFrame(frame.current);
    const glide = (to: Camera) => {
      stop();
      const from = now.current;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return show(to);
      const began = performance.now();
      const step = (time: number) => {
        const t = between(0, (time - began) / GLIDE_MS, 1);
        const e = 1 - (1 - t) ** 3;
        show({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, k: from.k + (to.k - from.k) * e });
        if (t < 1) frame.current = requestAnimationFrame(step);
      };
      frame.current = requestAnimationFrame(step);
    };
    const room = () => ({ w: stage.current?.clientWidth ?? 0, h: stage.current?.clientHeight ?? 0 });
    const around = (point: Point, k: number): Camera => {
      const { x, y, k: old } = now.current;
      const next = between(ZOOM.min, k, ZOOM.max);
      return { x: point.x - ((point.x - x) * next) / old, y: point.y - ((point.y - y) * next) / old, k: next };
    };
    return {
      scale: () => now.current.k,
      holding: () => held.current,
      room: () => ({ w: room().w - EDGE * 2, h: room().h - EDGE * 2 }),
      pan(dx: number, dy: number) {
        stop();
        held.current = null;
        show({ ...now.current, x: now.current.x + dx, y: now.current.y + dy });
      },
      zoomAt(point: Point, k: number) {
        stop();
        held.current = null;
        show(around(point, k));
      },
      step(direction: 1 | -1) {
        const { w, h } = room();
        held.current = null;
        glide(around({ x: w / 2, y: h / 2 }, now.current.k * ZOOM.step ** direction));
      },
      frame(id: string, bounds: Rect, smooth: boolean) {
        const { w, h } = room();
        if (!w || !h) return;
        const to = id === WHOLE ? whole(bounds, w, h) : reading(bounds, w, h);
        held.current = id;
        if (smooth) glide(to);
        else {
          stop();
          show(to);
        }
      },
      reveal(box: Rect) {
        const { w, h } = room();
        const { x, y, k } = now.current;
        const shift = (start: number, size: number, low: number, high: number) => (start < low ? low - start : start + size > high ? Math.max(low - start, high - start - size) : 0);
        const dx = shift(x + box.x * k, box.w * k, EDGE, w - EDGE);
        const dy = shift(y + box.y * k, box.h * k, DOCK, h - EDGE);
        if (!dx && !dy) return;
        held.current = null;
        glide({ x: x + dx, y: y + dy, k });
      },
      leave: (view: string) => {
        stop();
        left = { view, camera: now.current, held: held.current };
      },
      resume(view: string) {
        if (left?.view !== view || left.held === WHOLE) return false;
        held.current = left.held;
        show(left.camera);
        return true;
      },
    };
  }, [show, stage]);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const at = (e: { clientX: number; clientY: number }) => {
      const rect = el.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : 1;
      if (e.ctrlKey || e.metaKey) camera.zoomAt(at(e), now.current.k * Math.exp(-between(-60, e.deltaY * unit, 60) * 0.009));
      else if (e.shiftKey && !e.deltaX) camera.pan(-e.deltaY * unit, 0);
      else camera.pan(-e.deltaX * unit, -e.deltaY * unit);
    };
    let pinched = 1;
    const onPinchStart = (e: Event) => {
      e.preventDefault();
      pinched = now.current.k;
    };
    const onPinch = (e: Event) => {
      e.preventDefault();
      const gesture = e as GestureEvent;
      camera.zoomAt(at(gesture), pinched * gesture.scale);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("gesturestart", onPinchStart);
    el.addEventListener("gesturechange", onPinch);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("gesturestart", onPinchStart);
      el.removeEventListener("gesturechange", onPinch);
      clearTimeout(settle.current);
    };
  }, [camera, stage]);

  return camera;
}

export type CameraControl = ReturnType<typeof useCamera>;
