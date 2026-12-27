import { ChevronDown, X } from "lucide-react";
import * as api from "../core/backend";
import Popover from "../core/Popover";
import type { CardView } from "../core/model";
import { Button, IconButton } from "../core/ui";
import { estimateAutonomy } from "./autonomy";
import Jobs from "./Jobs";
import LeaveCheck from "./LeaveCheck";
import NeedsYou from "./NeedsYou";
import { Running, Start } from "./Session";
import { useAction } from "./useAction";
import "./auto.css";

interface PanelProps {
  overview: api.Overview;
  cards: CardView[];
  written?: Date;
  refresh: () => Promise<void>;
  onClose: () => void;
  goSources: () => void;
}

function withScheduledAi(desk: api.Overview): api.Overview {
  const others = desk.sources.filter((s) => s.id !== "codex" && s.id !== "engine");
  return { ...desk, sources: [{ ...desk.automationEngine, title: "Scheduled AI · Claude Code" }, ...others] };
}

function explain({ autonomous, leave }: api.Overview) {
  if (!leave.agentAlive) return "The background helper is not running. Quit and reopen the app to start it; nothing runs until then.";
  return autonomous ? "Working while you are away. What it finds goes on your cards." : "Give the assistant one job to do while you are away.";
}

function Sources({ sources, checking, check, details }: { sources: api.Source[]; checking: boolean; check: () => void; details: () => void }) {
  const healthy = sources.filter((s) => s.state === "ok").length;
  const read = sources.filter((s) => s.state !== "off").length;
  return (
    <section aria-label="Sources">
      <div className="auto-section-head">
        <h2>Sources</h2>
        <span className="sub">
          {healthy} of {read} healthy
        </span>
        <button className="link" onClick={details}>
          Details
        </button>
      </div>
      <ul className="auto-list auto-sources">
        {sources
          .filter((s) => s.state !== "bad")
          .map((s) => (
            <li key={s.id}>
              <i className={`job-dot s-${s.state}`} role="img" aria-label={s.state} />
              <span>{s.title}</span>
              <span className="sub">{s.verified_through ?? s.window_to ?? ""}</span>
            </li>
          ))}
      </ul>
      <Button size="small" kind="secondary" loading={checking} onClick={check}>
        Check every source now
      </Button>
    </section>
  );
}

export default function AutonomousPanel({ overview: desk, cards, written, refresh, onClose, goSources }: PanelProps) {
  const overview = withScheduledAi(desk);
  const session = useAction(refresh);
  const check = useAction(refresh);
  const now = new Date();
  const estimate = estimateAutonomy(overview, cards, now, written ?? now);
  const on = overview.autonomous;
  const error = session.error || check.error;

  return (
    <Popover
      label="Autonomous mode"
      className="auto-panel"
      onClose={onClose}
      head={
        <div className="auto-head">
          <div>
            <h2>{on ? "Autonomous mode is on" : "Autonomous mode is off"}</h2>
            <p>{explain(overview)}</p>
          </div>
          <IconButton icon={X} label="Close" onClick={onClose} />
        </div>
      }
    >
      <div className="auto-body">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {on ? <Running overview={overview} action={session} /> : <Start overview={overview} left={estimate.sweepsRemaining} action={session} />}
        <NeedsYou overview={overview} estimate={estimate} />
        <details className="auto-more">
          <summary>
            <ChevronDown size={16} aria-hidden /> Background checks, schedules and reminders
          </summary>
          <div className="auto-body">
            <Jobs overview={overview} refresh={refresh} />
            <div className="auto-foot">
              <LeaveCheck overview={overview} />
              <Sources sources={overview.sources} checking={!!check.pending} check={() => void check.run("check", api.checkNow)} details={goSources} />
            </div>
          </div>
        </details>
      </div>
    </Popover>
  );
}
