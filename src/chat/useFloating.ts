import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import { type Point, clamp, track } from "../core/pointer";

interface Box extends Point {
  w: number;
  h: number;
}

const ORB_KEY = "assistant.orb";
const BOX_KEY = "assistant.box";
const ORB_SIZE = 48;
const EDGE = 4;
const MIN_WIDTH = 340;
const MIN_HEIGHT = 360;

const save = (key: string, value: Point) => localStorage.setItem(key, JSON.stringify(value));

function stored<T>(key: string, fallback: T): T {
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(key) ?? "{}") };
  } catch {
    return fallback;
  }
}

function within<T extends Point>(item: T, w: number, h: number): T {
  return {
    ...item,
    x: clamp(item.x, EDGE, Math.max(EDGE, window.innerWidth - w - EDGE)),
    y: clamp(item.y, EDGE, Math.max(EDGE, window.innerHeight - h - EDGE)),
  };
}

function fitBox(box: Box): Box {
  const w = Math.min(box.w, window.innerWidth - 2 * EDGE);
  const h = Math.min(box.h, window.innerHeight - 2 * EDGE);
  return within({ ...box, w, h }, w, h);
}

export function useFloating() {
  const [orb, setOrb] = useState<Point>(() => stored(ORB_KEY, { x: window.innerWidth - 68, y: window.innerHeight - 68 }));
  const [box, setBox] = useState<Box>(() => stored(BOX_KEY, { x: window.innerWidth - 456, y: window.innerHeight - 676, w: 436, h: 656 }));
  const orbMoved = useRef(false);

  useEffect(() => {
    const fit = () => {
      setOrb((o) => within(o, ORB_SIZE, ORB_SIZE));
      setBox(fitBox);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  const dragOrb = (e: ReactPointerEvent) => {
    let next = orb;
    orbMoved.current = false;
    track(
      e,
      (dx, dy) => {
        orbMoved.current = true;
        next = within({ x: orb.x + dx, y: orb.y + dy }, ORB_SIZE, ORB_SIZE);
        setOrb(next);
      },
      () => save(ORB_KEY, next),
    );
  };
  const changeBox = (e: ReactPointerEvent, change: (dx: number, dy: number) => Box) => {
    let next = box;
    track(
      e,
      (dx, dy) => {
        next = change(dx, dy);
        setBox(next);
      },
      () => save(BOX_KEY, next),
    );
  };
  const dragBox = (e: ReactPointerEvent) => changeBox(e, (dx, dy) => within({ ...box, x: box.x + dx, y: box.y + dy }, box.w, box.h));
  const resizeBox = (e: ReactPointerEvent) => {
    e.preventDefault();
    changeBox(e, (dx, dy) => ({
      ...box,
      w: clamp(box.w + dx, MIN_WIDTH, window.innerWidth - box.x - EDGE),
      h: clamp(box.h + dy, MIN_HEIGHT, window.innerHeight - box.y - EDGE),
    }));
  };
  return { orb, box, orbMoved, dragOrb, dragBox, resizeBox };
}
