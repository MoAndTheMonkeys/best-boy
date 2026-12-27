import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Desk } from "../../src/app/view";
import type { DeskEvent } from "../../src/core/model";
import { type Command, type Snapshot, commandOf, toCard } from "../../src/share/team";
import { type Api, Refused, type Result } from "./api";

export const POLL_MS = 3000;

export function useTeam(api: Api, me: string, team: string, onLost: (reason: Refused) => void) {
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const latest = useRef<Snapshot | null>(null);
  const turn = useRef(0);
  const gone = useRef(false);

  const read = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await api.read(team, latest.current?.change);
      if (gone.current || mine !== turn.current) return;
      if ("cards" in next) {
        latest.current = next;
        setData(next);
      }
      setError("");
    } catch (failure) {
      if (gone.current || mine !== turn.current) return;
      if (failure instanceof Refused && [401, 403].includes(failure.status)) {
        latest.current = null;
        setData(null);
        onLost(failure);
      } else setError(failure instanceof Error ? failure.message : String(failure));
    }
  }, [api, team, onLost]);

  useEffect(() => {
    gone.current = false;
    const tick = () => void (team && !document.hidden && read());
    tick();
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      gone.current = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [read, team]);

  const run = useCallback(
    async (command: Command): Promise<Result> => {
      try {
        return await api.run(command, team);
      } catch (failure) {
        if (failure instanceof Refused && failure.status === 401) onLost(failure);
        throw failure instanceof Error ? failure.message : failure;
      } finally {
        await read();
      }
    },
    [api, team, read, onLost],
  );

  const written = useMemo(() => new Date(), []);
  const cards = useMemo(() => (data?.cards ?? []).map((card) => toCard(card, me)), [data, me]);
  const made = useRef(new Map<string, string>());
  const emit = useCallback(
    async (e: DeskEvent) => {
      const result = await run(commandOf(e, latest.current?.cards.find((c) => c.id === e.card)));
      if (e.action === "propose" && result.id) made.current.set(e.card, result.id);
    },
    [run],
  );
  const desk: Desk = useMemo(() => ({ cards, written, emit, reload: read }), [cards, written, emit, read]);
  return { data, desk, error, run, realId: (id: string) => made.current.get(id) ?? id };
}

export type TeamData = ReturnType<typeof useTeam>;
