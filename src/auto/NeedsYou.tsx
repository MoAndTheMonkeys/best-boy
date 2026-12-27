import { Clock } from "lucide-react";
import { needsFix, type Overview } from "../core/backend";
import { plural } from "../core/model";
import { StateMark } from "../core/StateMark";
import type { AutonomyEstimate } from "./autonomy";

export default function NeedsYou({ overview, estimate }: { overview: Overview; estimate: AutonomyEstimate }) {
  const { firstIntervention: first, flags, overdue, decisions, drafts } = estimate;
  const sources = overview.sources.filter(needsFix);
  const board = [
    flags > 0 && plural(flags, "red flag"),
    overdue > 0 && `${overdue} overdue`,
    decisions > 0 && `${plural(decisions, "decision")} to tap`,
    drafts > 0 && `${plural(drafts, "draft")} to send`,
  ].filter(Boolean);
  const lead = first && first.kind !== "source" ? first : null;
  return (
    <section aria-label="Needs you">
      <h2>Needs you</h2>
      <ul className="auto-list">
        {lead && (
          <li>
            <StateMark state={lead.kind === "helper" ? "bad" : "warn"} />
            <span>
              <b dir="auto">{lead.title}</b> {lead.detail}
            </span>
          </li>
        )}
        {board.length > 0 && (
          <li>
            <StateMark state="warn" />
            <span>
              <b>On the board</b> {board.join(" · ")}
            </span>
          </li>
        )}
        {sources.map((s) => (
          <li key={s.id}>
            <StateMark state={s.state} />
            <span>
              <b>{s.title}</b> {s.need ?? s.summary}
            </span>
          </li>
        ))}
        {!lead && !board.length && !sources.length && (
          <li>
            <StateMark state="ok" /> Nothing needs you right now.
          </li>
        )}
      </ul>
      {overview.lastSweep && (
        <p className="sub">
          <Clock size={13} aria-hidden /> Last sweep: {overview.lastSweep}
        </p>
      )}
    </section>
  );
}
