import type { Ref } from "react";
import { Minus, Plus, Scan, Sparkles } from "lucide-react";
import { IconButton, Segments } from "../core/ui";
import type { Grouping } from "./nodes";

const GROUPINGS: [Grouping, string][] = [
  ["project", "Project"],
  ["lane", "Lane"],
  ["day", "Day"],
];

export interface ControlsProps {
  grouping: Grouping;
  setGrouping: (grouping: Grouping) => void;
  messy: boolean;
  tidy: () => void;
  zoomLabel: Ref<HTMLOutputElement>;
  step: (direction: 1 | -1) => void;
  fit: () => void;
}

export function Controls({ grouping, setGrouping, messy, tidy, zoomLabel, step, fit }: ControlsProps) {
  return (
    <>
      <div className="mind-island is-top">
        <Segments label="Group by" value={grouping} options={GROUPINGS} onChange={setGrouping} />
      </div>
      <div className="mind-island is-bottom" role="group" aria-label="Zoom">
        <IconButton icon={Minus} label="Zoom out" onClick={() => step(-1)} />
        <output ref={zoomLabel} className="mind-zoom" aria-label="Zoom level" />
        <IconButton icon={Plus} label="Zoom in" onClick={() => step(1)} />
        <IconButton icon={Scan} label="Fit" title="Show the whole map" onClick={fit} />
        {messy && <IconButton icon={Sparkles} label="Tidy up" title="Tidy up: put every task back in its place" onClick={tidy} />}
      </div>
    </>
  );
}
