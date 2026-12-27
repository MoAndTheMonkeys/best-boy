import { needsFix, type Overview } from "../core/backend";
import { ago, plural } from "../core/model";
import { StateMark } from "../core/StateMark";
import { onWindows } from "../core/ui";

const FRESH_MS = 15 * 60 * 1000;

interface Check {
  ok: boolean;
  text: string;
  fix?: string;
}

function power({ leave, autonomous }: Overview): Check[] {
  if (onWindows) return [];
  const { onPower, sleepMinutes, agentAlive } = leave;
  const heldAwake = autonomous && agentAlive && onPower;
  return [
    { ok: onPower, text: onPower ? "On power" : "On battery", fix: "Plug in: on battery with the lid closed the Mac sleeps and checks pause." },
    {
      ok: sleepMinutes === 0 || heldAwake,
      text:
        sleepMinutes === 0
          ? "The Mac never sleeps on this power"
          : heldAwake
            ? "The helper requests wakefulness while Autonomous is on"
            : `The Mac sleeps after ${sleepMinutes ?? "?"} min idle`,
    },
  ];
}

function sourceAge({ sources }: Overview): Check {
  const fix = "Press Check every source now.";
  const times = sources.filter((s) => s.state !== "off").map((s) => Date.parse(s.checked));
  if (!times.length || times.some(Number.isNaN)) return { ok: false, text: "Not every source has been checked yet", fix };
  const oldest = Math.min(...times);
  return Date.now() - oldest < FRESH_MS
    ? { ok: true, text: "Every source checked in the last 15 minutes" }
    : { ok: false, text: `Sources last checked ${ago(new Date(oldest).toISOString())}`, fix };
}

function checks(overview: Overview): Check[] {
  const { agentAlive, agentVersion } = overview.leave;
  const issues = overview.sources.filter(needsFix).length;
  const paused = overview.jobs.filter((j) => !j.enabled && j.kind === "recurring" && j.id !== "sweep");
  return [
    {
      ok: agentAlive,
      text: agentAlive ? `Background helper running (${agentVersion ?? "?"})` : "Background helper not running",
      fix: "Quit and reopen the app; it starts the helper.",
    },
    ...paused.map((j) => ({ ok: false, text: j.title + " is paused" })),
    ...power(overview),
    sourceAge(overview),
    ...(issues ? [{ ok: false, text: `${plural(issues, "source issue")} · see Needs you` }] : []),
  ];
}

export default function LeaveCheck({ overview }: { overview: Overview }) {
  const rows = checks(overview);
  return (
    <section aria-label="Ready to leave">
      <h2>{rows.every((r) => r.ok) ? "Ready to leave" : "Before you leave"}</h2>
      <ul className="auto-list">
        {rows.map((r) => (
          <li key={r.text}>
            <StateMark state={r.ok ? "ok" : "warn"} />
            <span>
              {r.text}
              {!r.ok && r.fix && <span className="sub"> {r.fix}</span>}
            </span>
          </li>
        ))}
      </ul>
      <p className="sub">{overview.leave.lidNote}</p>
    </section>
  );
}
