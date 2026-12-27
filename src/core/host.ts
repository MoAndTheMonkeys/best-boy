import { type ComponentType, createContext, useContext } from "react";
import type { TaskChat } from "./bus";
import type { CardView, Draft } from "./model";
import type { Emit } from "./useDesk";

export interface DraftProps {
  c: CardView;
  d: Draft;
  emit: Emit;
  onChanged: () => void;
}

export interface Host {
  openLink: (link: string) => Promise<string>;
  ask?: { about: (task: TaskChat) => void; text: (text: string) => void };
  images?: { save: (bytes: number[], ext: string) => Promise<string>; src: (path: string) => string };
  Draft?: ComponentType<DraftProps>;
  Sharing?: ComponentType<{ c: CardView }>;
}

const HostContext = createContext<Host | null>(null);

export const HostProvider = HostContext.Provider;

export function useHost(): Host {
  const host = useContext(HostContext);
  if (!host) throw new Error("No host: wrap the screens in HostProvider");
  return host;
}
