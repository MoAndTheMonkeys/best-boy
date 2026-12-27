import { useState } from "react";
import { Play, X } from "lucide-react";
import Popover from "../core/Popover";
import { Button, IconButton } from "../core/ui";
import MenuRow, { walkRows } from "../home/MenuRow";
import type { Show } from "./view";

const LENGTHS: { label: string; cards?: number }[] = [{ label: "10 min", cards: 3 }, { label: "20 min", cards: 6 }, { label: "Everything" }];

export default function RunButton({ show }: { show: Show }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Button size="small" icon={Play} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        Run the day
      </Button>
      {open && (
        <Popover
          label="How long do you have?"
          className="run-choice"
          transient
          onClose={close}
          onKeyDown={walkRows}
          head={
            <div className="run-choice-head">
              <h2>How long do you have?</h2>
              <IconButton icon={X} label="Close" onClick={close} />
            </div>
          }
        >
          <div className="menu-rows">
            {LENGTHS.map(({ label, cards }, i) => (
              <MenuRow
                key={label}
                icon={Play}
                label={label}
                value={cards ? `${cards} cards` : "Every open card"}
                data-first={i === 0 || undefined}
                onClick={() => {
                  close();
                  show("run", cards);
                }}
              />
            ))}
          </div>
        </Popover>
      )}
    </>
  );
}
