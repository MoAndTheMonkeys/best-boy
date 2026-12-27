import { useState } from "react";
import { AlarmClock, Bot, CircleCheckBig, Columns3, ExternalLink, Reply, Undo2 } from "lucide-react";
import { useHost } from "../core/host";
import { type CardView, DONE_LANE, type Lane, PRIORITIES, backText, taskContext } from "../core/model";
import { Button, type Icon } from "../core/ui";
import { isWaiting } from "../run/agenda";
import { PRIORITY } from "./Mark";
import Picker from "./Picker";
import { parkChoices } from "./park";
import type { Send } from "./useSend";
import { sourceLabel, sourceVerb, useSource } from "./useSource";

function Act({ icon: Glyph, label, title, main, onClick }: { icon: Icon; label: string; title: string; main?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`card-act ${main ? "is-main" : ""}`} title={title} data-row onClick={onClick}>
      <Glyph size={15} aria-hidden /> {label}
    </button>
  );
}

function ParkForm({ park }: { park: (at: Date) => void }) {
  const [custom, setCustom] = useState("");
  const at = custom ? new Date(custom) : null;
  const valid = !!at && at.getTime() > Date.now();
  return (
    <form
      className="picker-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (at && valid) park(at);
      }}
    >
      <input type="datetime-local" aria-label="Park until a date and time" value={custom} onChange={(e) => setCustom(e.target.value)} />
      <Button type="submit" size="small" kind="secondary" disabled={!valid}>
        Park
      </Button>
    </form>
  );
}

const NOW = "now";

function ParkPicker({ c, send }: { c: CardView; send: Send }) {
  const back = backText(c);
  const times = parkChoices(new Date());
  return (
    <Picker
      icon={AlarmClock}
      label="Park until"
      shown={back ?? "Park"}
      tone={back ? "is-parked" : ""}
      choices={[...(back ? [{ id: NOW, label: "Bring back now", icon: Undo2 }] : []), ...times.map(({ label, time }) => ({ id: label, label, hint: time }))]}
      pick={(id) => send("park", id === NOW ? null : times.find((t) => t.label === id)!.at.toISOString())}
      extra={(close) => (
        <ParkForm
          park={(at) => {
            close();
            void send("park", at.toISOString());
          }}
        />
      )}
    />
  );
}

export default function CardActions({ c, lanes, send, error, onClose }: { c: CardView; lanes: Lane[]; send: Send; error: string; onClose: () => void }) {
  const { ask } = useHost();
  const work = c.rights !== "read";
  const source = useSource(c.link);
  const priority = c.priority ?? "Normal";
  return (
    <div className="card-tools" role="group" aria-label="What to do">
      <div className="card-acts">
        {work && <Act
          icon={c.done ? Undo2 : CircleCheckBig}
          label={c.done ? "Bring back" : "Done"}
          title={c.done ? "Put it back on the board" : "Mark it done"}
          main
          onClick={() => void send(c.done ? "undone" : "done").then((saved) => saved && !c.done && onClose())}
        />}
        {c.link && <Act icon={ExternalLink} label={sourceVerb(c.link)} title={sourceLabel(c.link)} onClick={() => void source.open()} />}
        {ask && <Act icon={Bot} label="Ask" title="Ask the assistant about this" onClick={() => ask.about({ id: c.id, title: c.title, scope: taskContext(c) })} />}
        {ask && isWaiting(c) && (
          <Act icon={Reply} label="Follow up" title="Have the assistant draft a follow-up" onClick={() => ask.text(`Draft a follow-up for this waiting task, for me to review: ${taskContext(c)}`)} />
        )}
      </div>
      <div className="card-picks">
        {!c.done && work && (
          <Picker
            icon={Columns3}
            label="Move to"
            shown={lanes.find((l) => l.id === c.lane)?.title ?? c.lane}
            value={c.lane}
            choices={lanes.filter((l) => l.id !== DONE_LANE).map((l) => ({ id: l.id, label: l.title }))}
            pick={(id) => send("move", id)}
          />
        )}
        {!c.rights && <Picker
          icon={PRIORITY[priority].icon}
          label="Priority"
          shown={priority}
          tone={PRIORITY[priority].tone}
          value={priority}
          choices={[...PRIORITIES].reverse().map((p) => ({ id: p, label: p, icon: PRIORITY[p].icon, tone: PRIORITY[p].tone }))}
          pick={(p) => send("priority", p)}
        />}
        {!c.done && <ParkPicker c={c} send={send} />}
      </div>
      {source.said && (
        <p role="status" className={source.said.ok ? "sub" : "error"}>
          {source.said.text}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
