import { type RefObject, useEffect, useRef } from "react";

const stack: object[] = [];

export function useLayer(box: RefObject<HTMLElement | null>, onClose: () => void, trigger: HTMLElement | null = null) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const layer = {};
    const listening = new AbortController();
    const { signal } = listening;
    const onTop = () => stack[stack.length - 1] === layer;
    let startedInside = false;
    const inside = (target: EventTarget | null) =>
      target instanceof Element &&
      (!!box.current?.contains(target) || !!target.closest("[data-companion]") || (!!trigger?.matches("button") && trigger.contains(target)));

    stack.push(layer);
    window.addEventListener("pointerdown", (e) => (startedInside = inside(e.target)), { signal, capture: true });
    window.addEventListener(
      "click",
      (e) => {
        if (onTop() && !inside(e.target) && !(e.detail > 0 && startedInside)) close.current();
      },
      { signal, capture: true },
    );
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.key !== "Escape" || e.defaultPrevented || !onTop() || document.querySelector("dialog[open]")) return;
        e.preventDefault();
        close.current();
      },
      { signal },
    );
    return () => {
      listening.abort();
      stack.splice(stack.indexOf(layer), 1);
    };
  }, [box, trigger]);
}
