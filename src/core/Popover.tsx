import { type HTMLAttributes, type PointerEvent, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLayer } from "./layers";
import { type Size, beside, inWindow, under } from "./place";
import { type Point, track } from "./pointer";
import { lastPress, rememberHome } from "./press";
import "./popover.css";

interface PopoverProps extends HTMLAttributes<HTMLDivElement> {
  label: string;
  head?: ReactNode;
  foot?: ReactNode;
  transient?: boolean;
  tucked?: boolean;
  onClose: () => void;
  "data-card-menu"?: string;
}

const view = (): Size => ({ w: window.innerWidth, h: window.innerHeight });
const sizeOf = (panel: HTMLElement): Size => ({ w: panel.offsetWidth, h: panel.offsetHeight });

export default function Popover({ label, head, foot, transient = false, tucked = false, onClose, className = "", children, ...rest }: PopoverProps) {
  const box = useRef<HTMLDivElement>(null);
  const at = useRef<Point | null>(null);
  const [press] = useState(lastPress);
  useLayer(box, onClose, press.home);

  const put = useCallback((next: Point) => {
    const panel = box.current;
    if (!panel) return;
    const { x, y } = inWindow(next, sizeOf(panel), view());
    at.current = { x, y };
    panel.style.left = `${x}px`;
    panel.style.top = `${y}px`;
  }, []);

  useLayoutEffect(() => {
    const panel = box.current;
    if (!panel) return;
    const first = tucked ? under(press.home?.getBoundingClientRect() ?? press.rect, sizeOf(panel), view()) : beside(press.rect, sizeOf(panel), view());
    panel.style.transformOrigin = first.origin;
    put(first);
    const settle = () => at.current && put(at.current);
    const grown = new ResizeObserver(settle);
    grown.observe(panel);
    window.addEventListener("resize", settle);
    return () => {
      grown.disconnect();
      window.removeEventListener("resize", settle);
    };
  }, [press, put, tucked]);

  useEffect(() => {
    const panel = box.current;
    if (!panel) return;
    if (transient) rememberHome(panel, press.home);
    (panel.querySelector<HTMLElement>("[data-first]") ?? panel).focus({ preventScroll: true });
    return () => {
      const active = document.activeElement;
      if (active && active !== document.body && !panel.contains(active)) return;
      press.home?.focus({ preventScroll: true });
    };
  }, [press, transient]);

  const drag = (e: PointerEvent) => {
    const from = at.current;
    if (!from || !box.current?.contains(e.target as Element) || (e.target as Element).closest("button, a, input, label")) return;
    track(e, (dx, dy) => put({ x: from.x + dx, y: from.y + dy }));
  };

  return createPortal(
    <div ref={box} tabIndex={-1} role="dialog" aria-label={label} className={`popover ${className}`} data-transient={transient || undefined} {...rest}>
      {head && (
        <header className="pop-head" onPointerDown={drag}>
          {head}
        </header>
      )}
      <div className="pop-body">{children}</div>
      {foot && <footer className="pop-foot">{foot}</footer>}
    </div>,
    document.body,
  );
}
