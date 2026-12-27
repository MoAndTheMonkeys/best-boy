import { type FocusEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { BoardViewProps } from "../app/view";
import { plural } from "../core/model";
import { useMinute } from "../core/useMinute";
import { Controls } from "./Controls";
import { HUB, HUB_SIZE, type Plan, type Point, type Room, boundsOf, layoutMind, linkPath } from "./layout";
import "./mind.css";
import { branchesOf } from "./nodes";
import { ProjectNode } from "./ProjectNode";
import { WHOLE, useCamera } from "./useCamera";
import { useDrag } from "./useDrag";
import { useMemory } from "./useMemory";

const NOTHING: string[] = [];
const FIRST_ROOM: Room = { w: 1150, h: 680 };

let past: { view: string; room: Room; plan: Plan } | null = null;

export default function MindPage({ desk, filter, open, board }: BoardViewProps) {
  const stage = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const zoomLabel = useRef<HTMLOutputElement>(null);
  const camera = useCamera(stage, layer, zoomLabel);
  const { grouping, sheet, setGrouping, setSheet } = useMemory();
  const { shown, active, query, focus, showDone } = filter;
  const { emit, written, cards } = desk;
  const minute = useMinute();
  const [room, setRoom] = useState(() => past?.room ?? FIRST_ROOM);

  const hunting = query.trim() || focus ? `${focus ?? ""}|${query.trim()}` : "";
  const view = [grouping, showDone, hunting, ...active].join("|");
  const [found, setFound] = useState({ hunting: "", folded: NOTHING });
  const folded = !hunting ? sheet.folded : found.hunting === hunting ? found.folded : NOTHING;

  const branches = useMemo(() => branchesOf(shown, grouping, board, new Date(minute * 60000), written), [shown, grouping, board, written, minute]);
  const layout = useMemo(() => {
    const drawn = branches.map((branch) => ({ id: branch.id, leaves: folded.includes(branch.id) ? [] : branch.leaves }));
    return layoutMind(drawn, room, sheet.pins, past?.view === view && past.room === room ? past.plan : undefined);
  }, [branches, folded, room, sheet.pins, view]);
  const boxes = useMemo(() => new Map(layout.boxes.map((box) => [box.id, box])), [layout]);
  const colors = useMemo(() => new Map(branches.map(({ id, color }) => [id, color])), [branches]);
  const around = useCallback((id: string) => boundsOf(id === WHOLE ? layout.boxes : layout.boxes.filter((box) => box.id === id || box.parent === id)), [layout]);

  const seen = useRef<{ view: string; room: Room } | null>(null);
  const anchor = useRef<{ id: string; at: Point } | null>(null);
  const wanted = useRef<string | null>(null);
  const jump = useRef(true);
  const latest = useRef(around);
  useLayoutEffect(() => {
    past = { view, room, plan: layout.plan };
    latest.current = around;
    const held = anchor.current;
    const box = held && boxes.get(held.id);
    anchor.current = null;
    if (held && box) camera.pan((held.at.x - box.x) * camera.scale(), (held.at.y - box.y) * camera.scale());
    if (wanted.current && boxes.has(wanted.current)) camera.frame(wanted.current, around(wanted.current), true);
    wanted.current = null;
    const before = seen.current;
    if (before?.view === view && before.room === room) return;
    seen.current = { view, room };
    if (before || !camera.resume(view)) camera.frame(WHOLE, around(WHOLE), !jump.current);
    jump.current = false;
  }, [layout, around, boxes, view, room, camera]);

  useEffect(() => {
    const watch = new ResizeObserver(() => {
      const held = camera.holding();
      const next = camera.room();
      if (held === WHOLE && next.w > 0 && next.h > 0) {
        jump.current = true;
        setRoom((old) => (old.w === next.w && old.h === next.h ? old : next));
      } else if (held) camera.frame(held, latest.current(held), false);
    });
    watch.observe(stage.current!);
    return () => watch.disconnect();
  }, [camera]);
  useEffect(
    () => () => {
      if (seen.current) camera.leave(seen.current.view);
      seen.current = null;
      jump.current = true;
    },
    [camera],
  );

  const fit = useCallback(() => {
    jump.current = false;
    setRoom({ ...camera.room() });
  }, [camera]);

  const flip = useCallback(
    (id: string) => {
      const next = (old: string[]) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id]);
      if (hunting) setFound({ hunting, folded: next(folded) });
      else setSheet((old) => ({ ...old, folded: next(old.folded) }));
    },
    [hunting, folded, setSheet],
  );
  const onFold = useCallback(
    (id: string) => {
      const box = boxes.get(id);
      if (box) anchor.current = { id, at: box };
      flip(id);
    },
    [boxes, flip],
  );
  const onRead = useCallback(
    (id: string) => {
      if (folded.includes(id)) {
        wanted.current = id;
        flip(id);
      } else if (camera.holding() === id) fit();
      else camera.frame(id, around(id), true);
    },
    [folded, flip, camera, around, fit],
  );

  const onDrop = useCallback(
    (id: string, shift: Point) => {
      const box = boxes.get(id);
      if (!box) return;
      const rest = box.rest ?? box;
      const alive = new Set(cards.map((c) => c.id));
      setSheet((old) => ({
        ...old,
        pins: {
          ...Object.fromEntries(Object.entries(old.pins).filter(([key]) => alive.has(key) || key.startsWith("branch:"))),
          [id]: { x: Math.round(box.x + shift.x - rest.x), y: Math.round(box.y + shift.y - rest.y) },
        },
      }));
    },
    [boxes, cards, setSheet],
  );
  const drag = useDrag(layer, boxes, camera, onDrop);

  const tidy = () => {
    setSheet(() => ({ pins: {}, folded: [] }));
    fit();
  };
  const onFocus = (e: FocusEvent<HTMLDivElement>) => {
    const box = boxes.get((e.target as HTMLElement).closest<HTMLElement>("[data-box]")?.dataset.box ?? "");
    if (box && e.target.matches(":focus-visible")) camera.reveal(box);
  };
  const messy = Object.keys(sheet.pins).length > 0 || sheet.folded.length > 0;

  return (
    <div ref={stage} className="mind" aria-label="Mind map" role="region" onFocus={onFocus} {...drag}>
      <Controls {...{ grouping, setGrouping, messy, tidy, zoomLabel, fit }} step={camera.step} />
      <div ref={layer} className="mind-layer">
        <svg className="mind-links" width={1} height={1} aria-hidden>
          {layout.boxes.map((box) => box.parent && <path key={box.id} className={`mind-link c-${colors.get(box.parent === HUB ? box.id : box.parent)}`} data-stem={box.parent === HUB || undefined} data-link={box.id} d={linkPath(boxes.get(box.parent)!, box)} />)}
        </svg>
        <div className="mind-box hub" data-box={HUB} style={{ transform: `translate(${-HUB_SIZE.w / 2}px, ${-HUB_SIZE.h / 2}px)`, width: HUB_SIZE.w, height: HUB_SIZE.h }}>
          <strong>You</strong>
          <span>{shown.length === 0 ? "Nothing here" : plural(shown.length, "task")}</span>
        </div>
        <ul role="list" className="mind-tree" aria-label={`Tasks by ${grouping}`}>
          {branches.map((branch) => (
            <ProjectNode key={branch.id} {...{ branch, boxes, emit, open, onFold, onRead }} folded={folded.includes(branch.id)} />
          ))}
        </ul>
      </div>
    </div>
  );
}
