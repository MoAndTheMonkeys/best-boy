import type { Rect } from "./place";

export interface Press {
  rect: Rect;
  home: HTMLElement | null;
}

const FOCUSABLE = "button, a[href], input, textarea, select, summary, [tabindex]";
const homes = new WeakMap<Element, HTMLElement | null>();
let last: Press | null = null;

function homeOf(el: HTMLElement | null): HTMLElement | null {
  const choice = el?.closest("[data-transient]");
  return choice ? (homes.get(choice) ?? null) : el;
}

function pressedOn(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  return target.closest<HTMLElement>(FOCUSABLE) ?? target.closest("[data-card], [data-node]")?.querySelector<HTMLElement>("button") ?? null;
}

export function watchPresses() {
  window.addEventListener(
    "pointerdown",
    (e) => {
      last = { rect: { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }, home: homeOf(pressedOn(e.target)) };
    },
    true,
  );
  window.addEventListener(
    "keydown",
    () => {
      const focused = document.activeElement;
      if (!(focused instanceof HTMLElement) || focused === document.body) return;
      last = { rect: focused.getBoundingClientRect(), home: homeOf(focused) };
    },
    true,
  );
}

export function lastPress(): Press {
  const x = window.innerWidth / 2;
  const y = window.innerHeight / 3;
  return last ?? { rect: { left: x, right: x, top: y, bottom: y }, home: null };
}

export const rememberHome = (choice: Element, home: HTMLElement | null) => void homes.set(choice, home);
