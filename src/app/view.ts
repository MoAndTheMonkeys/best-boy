import type { Board } from "../core/model";
import type { Desk as LiveDesk } from "../core/useDesk";
import type { Filter } from "../core/useFilter";

export type Layer = "capture" | "todo" | "run";

export type Desk = Pick<LiveDesk, "cards" | "written" | "emit" | "reload">;

export interface DeskView {
  desk: Desk;
  filter: Filter;
  open: (card: string) => void;
}

export type Show = (layer: Layer, limit?: number) => void;

export interface BoardViewProps extends DeskView {
  board: Board;
}
