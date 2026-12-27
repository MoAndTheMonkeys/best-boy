import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as api from "../core/backend";
import type { ShareDesk } from "./Sharing";
import { forServer, sharedIn } from "./sent";
import type { Person, Snapshot, TeamCard } from "./team";

const POLL_MS = 20000;

interface Me extends Person {
  account: string;
  teams: Person[];
}
interface Known {
  me: Me;
  snapshots: Record<string, Snapshot>;
}

export interface TeamLink {
  site: string | null;
  desk: ShareDesk | null;
  error: string;
  connect: (code: string) => Promise<void>;
  leave: () => Promise<void>;
}

async function look(before: Known | null): Promise<Known> {
  const me = await api.teamCall<Me>("me", {});
  const read = await Promise.all(
    me.teams.map(async ({ id }) => {
      const old = before?.snapshots[id];
      const next = await api.teamCall<Snapshot | { change: string }>("snapshot", { teamId: id, ...(old && { since: old.change }) });
      return [id, "cards" in next ? next : old!] as const;
    }),
  );
  return { me, snapshots: Object.fromEntries(read) };
}

export function useShareDesk(): TeamLink {
  const [site, setSite] = useState<string | null>(null);
  const [known, setKnown] = useState<Known | null>(null);
  const [error, setError] = useState("");
  const latest = useRef<Known | null>(null);
  const turn = useRef(0);

  useEffect(() => void api.teamState().then(setSite, () => undefined), []);

  const read = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await look(latest.current);
      if (mine !== turn.current) return;
      latest.current = next;
      setKnown(next);
      setError("");
    } catch (failure) {
      if (mine === turn.current) setError(String(failure));
    }
  }, []);

  useEffect(() => {
    if (!site) return;
    const tick = () => void (!document.hidden && read());
    tick();
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      turn.current += 1;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [site, read]);

  const forget = () => {
    turn.current += 1;
    latest.current = null;
    setKnown(null);
    setError("");
  };
  const connect = async (code: string) => {
    const next = await api.teamConnect(code);
    forget();
    setSite(next);
  };
  const leave = async () => {
    setSite(await api.teamLeave());
    forget();
  };

  const desk = useMemo<ShareDesk | null>(() => {
    if (!site || !known) return null;
    const { me, snapshots } = known;
    const shared = me.teams.flatMap(({ id }) => sharedIn(id, snapshots[id], me));
    const of = (card: string) => {
      const found = shared.find((s) => s.card === card);
      if (!found) throw new Error("This card is not shared any more");
      return found;
    };
    const send = async (command: string, args: Record<string, unknown>) => {
      await api.teamCall(command, { ...args, requestId: crypto.randomUUID() });
      await read();
    };
    return {
      me: { ...me, role: "member" },
      teams: me.teams.map(({ id, name }) => ({ id, name, people: snapshots[id].people })),
      shared,
      share: async (card, to) => {
        await send("share", { teamId: to.team, personId: to.person, card: forServer(card, me.name) });
        const elsewhere = shared.find((s) => s.card === card.origin && s.team !== to.team);
        if (elsewhere) await send("takeBack", { teamId: elsewhere.team, cardId: elsewhere.live.id });
      },
      takeBack: async (card) => {
        const { team, live } = of(card);
        await send("takeBack", { teamId: team, cardId: live.id });
      },
      tell: async (card, text) => {
        const { team, live } = of(card);
        await send("addNote", { teamId: team, cardId: live.id, text });
      },
      finish: async (card) => {
        const { team, live } = of(card);
        await send("editCard", { teamId: team, cardId: live.id, revision: live.revision, patch: { lane: "done" } });
      },
      seenAs: (teamId, personId) => api.teamCall<TeamCard[]>("seenAs", { teamId, personId }),
    };
  }, [site, known, read]);
  return { site, desk, error, connect, leave };
}
