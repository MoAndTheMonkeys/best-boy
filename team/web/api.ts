import type { Command, Person, Role, Snapshot, TeamCard } from "../../src/share/team";

export interface Team extends Person {
  role: Role;
}
export interface Me extends Person {
  account: string;
  admin: boolean;
  teams: Team[];
  waiting: Person[];
}
export interface TeamSummary extends Person {
  heads: string[];
  people: number;
  asking: (Person & { account: string })[];
}
export type Result = { id?: string; token?: string; code?: string };

export interface Api {
  me: () => Promise<Me>;
  read: (team: string, since?: string) => Promise<Snapshot | { change: string }>;
  seenAs: (team: string, person: string) => Promise<TeamCard[]>;
  teams: () => Promise<TeamSummary[]>;
  run: (command: Command, team?: string) => Promise<Result>;
  deviceCode: () => Promise<string>;
  forgetDevices: () => Promise<void>;
  leave: () => Promise<void>;
}

export class Refused extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const OFFLINE = "No connection. What you see may be old; nothing was saved.";

async function ask<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/${path}`, { cache: "no-store", signal: AbortSignal.timeout(10000), ...init }).catch(() => {
    throw new Refused(0, OFFLINE);
  });
  const value = await response.json().catch(() => ({ error: OFFLINE }));
  if (!response.ok) throw new Refused(response.status, value.error ?? "Not saved");
  return value as T;
}

export function httpApi(): Api {
  let csrf = "";
  const post = <T>(path: string, body: unknown = {}) =>
    ask<T>(path, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF": csrf }, body: JSON.stringify(body) });
  const command = <T>(name: string, args: Record<string, unknown>) => post<T>("command", { command: name, args });
  return {
    me: async () => {
      const { csrf: next, ...me } = await ask<Me & { csrf: string }>("me");
      csrf = next;
      return me;
    },
    read: (teamId, since) => command("snapshot", { teamId, ...(since && { since }) }),
    seenAs: (teamId, personId) => command("seenAs", { teamId, personId }),
    teams: () => command("teams", {}),
    run: ({ name, args }, teamId) => command(name, { ...args, ...(teamId && { teamId }), requestId: crypto.randomUUID() }),
    deviceCode: async () => (await post<{ code: string }>("device-code")).code,
    forgetDevices: () => post("forget-devices"),
    leave: () => post("logout"),
  };
}
