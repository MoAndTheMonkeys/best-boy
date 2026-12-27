import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as api from "./backend";
import type { Board, CardView, DeskEvent } from "./model";

export type Emit = (e: DeskEvent) => Promise<void>;

const DESK_POLL_MS = 3000;
const OVERVIEW_POLL_MS = 15000;

function usePolling(run: () => Promise<void>, ms: number) {
  useEffect(() => {
    let reading = false;
    const tick = async () => {
      if (document.hidden || reading) return;
      reading = true;
      await run();
      reading = false;
    };
    const onVisible = () => void tick();
    onVisible();
    const timer = setInterval(onVisible, ms);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [run, ms]);
}

export function useDesk() {
  const [workspace, setWorkspace] = useState<string | null | undefined>(undefined);
  const [view, setView] = useState<{ board: Board; cards: CardView[] } | null>(null);
  const [overview, setOverview] = useState<api.Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const revision = useRef<string | undefined>(undefined);
  const asked = useRef(0);
  const applied = useRef(0);

  useEffect(() => {
    void api.getConfig().then((d) => setWorkspace(d ?? null), (e) => setError(String(e)));
  }, []);

  const read = useCallback(
    async (known?: string) => {
      if (!workspace) return;
      const turn = ++asked.current;
      try {
        const next = await api.deskView(known);
        if (turn < applied.current) return;
        applied.current = turn;
        revision.current = next.rev;
        if (next.board && next.cards) setView({ board: next.board, cards: next.cards });
        setError(null);
      } catch (e) {
        if (turn >= applied.current) setError(String(e));
      }
    },
    [workspace],
  );
  const poll = useCallback(() => read(revision.current), [read]);
  const reload = useCallback(() => read(), [read]);

  const refreshOverview = useCallback(async () => {
    if (!workspace) return;
    try {
      const next = await api.overview();
      setOverview((old) => (old && JSON.stringify(old) === JSON.stringify(next) ? old : next));
    } catch (e) {
      setError(String(e));
    }
  }, [workspace]);

  usePolling(poll, DESK_POLL_MS);
  usePolling(refreshOverview, OVERVIEW_POLL_MS);

  const emit: Emit = useCallback(
    async (e) => {
      try {
        await api.appendEvent(e);
      } catch (failure) {
        setError(String(failure));
        throw failure;
      }
      await poll();
    },
    [poll],
  );

  const fail = useCallback((failure: unknown) => setError(String(failure)), []);

  const written = useMemo(() => new Date(view?.board.generatedAt ?? 0), [view]);
  return { workspace, setWorkspace, board: view?.board ?? null, cards: view?.cards ?? NO_CARDS, written, overview, error, fail, emit, reload, refreshOverview };
}

const NO_CARDS: CardView[] = [];
export type Desk = ReturnType<typeof useDesk>;
