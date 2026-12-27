import { useState } from "react";
import { CalendarClock, Repeat, Square, TimerReset } from "lucide-react";
import * as api from "../core/backend";
import { plural, when } from "../core/model";
import { Button } from "../core/ui";
import Picker from "../home/Picker";
import { SWEEP_CAP } from "./autonomy";
import { GAPS, HOURS, OWN, type Plan, RUNS, WORK, gapText, hoursText, promise, reportParts, reportsOf, workOf } from "./plan";
import type { Action } from "./useAction";

const FIRST_PLAN: Plan = { hours: 8, every: 120, runs: 3 };
const NO_AI = /^No AI run: /;

function Report({ text }: { text: string }) {
  const { lead, rest } = reportParts(text);
  return (
    <div>
      <p dir="auto">{lead}</p>
      {rest && (
        <details>
          <summary>Read the full report</summary>
          <p dir="auto">{rest}</p>
        </details>
      )}
    </div>
  );
}

function Reports({ overview, title }: { overview: api.Overview; title: string }) {
  const reports = reportsOf(overview);
  if (!reports.length) return null;
  return (
    <div className="session-reports">
      <h3>{title}</h3>
      <ol>
        {reports.map((r) => (
          <li key={r.started} data-failed={r.ok === false || undefined}>
            <time dateTime={r.started}>{when(r.started)}</time>
            <Report text={(r.summary ?? (r.ok ? "Finished" : "Failed")).replace(NO_AI, "Nothing to do: ")} />
          </li>
        ))}
      </ol>
    </div>
  );
}

export function Running({ overview, action }: { overview: api.Overview; action: Action }) {
  const { session, leave, autonomousUntil } = overview;
  const work = workOf(session.task);
  const job = overview.jobs.find((j) => j.id === "sweep");
  const working = job?.state === "running";
  const next = !leave.agentAlive ? "Waiting for the background helper" : working ? "Working on it now" : job?.nextRun ? `Next run ${when(job.nextRun)}` : "Starting";
  return (
    <section className="session" aria-label="Current session">
      <div className="session-now">
        <work.icon size={18} aria-hidden />
        <div>
          <h3 dir="auto">{work.label}</h3>
          <p>
            {next}
            {autonomousUntil && `, stops ${when(autonomousUntil)}`}
          </p>
        </div>
        <Button kind="secondary" icon={Square} loading={action.pending === "stop"} onClick={() => void action.run("stop", api.autonomousStop)}>
          Stop
        </Button>
      </div>
      {session.runs > 0 && (
        <div className="session-count">
          <div role="progressbar" aria-label="Runs done" aria-valuemin={0} aria-valuemax={session.runs} aria-valuenow={session.done}>
            <i style={{ width: `${(session.done / session.runs) * 100}%` }} />
          </div>
          <span>
            {session.done} of {plural(session.runs, "run")} done
          </span>
        </div>
      )}
      <Reports overview={overview} title="What it did" />
    </section>
  );
}

export function Start({ overview, left, action }: { overview: api.Overview; left: number; action: Action }) {
  const [chosen, setChosen] = useState(WORK[0].id);
  const [own, setOwn] = useState("");
  const [plan, setPlan] = useState(FIRST_PLAN);
  const work = WORK.find((w) => w.id === chosen) ?? WORK[0];
  const task = chosen === OWN ? own.trim() : work.task;
  const blank = chosen === OWN && !task;
  const pick = (key: keyof Plan) => (id: string) => setPlan((old) => ({ ...old, [key]: Number(id) }));
  const choices = (values: number[], text: (value: number) => string) => values.map((value) => ({ id: String(value), label: text(value) }));

  return (
    <>
      <form
        className="session"
        aria-label="Start a session"
        onSubmit={(e) => {
          e.preventDefault();
          if (!blank) void action.run("start", () => api.autonomousStart({ task, ...plan }));
        }}
      >
        <fieldset>
          <legend>What should I work on?</legend>
          {WORK.map(({ id, icon: Glyph, label, about }) => (
            <label key={id} className="session-work">
              <input type="radio" name="work" value={id} checked={chosen === id} onChange={() => setChosen(id)} />
              <Glyph size={16} aria-hidden />
              <span>
                <b>{label}</b> <small>{about}</small>
              </span>
            </label>
          ))}
        </fieldset>
        {chosen === OWN && (
          <textarea
            autoFocus
            dir="auto"
            rows={3}
            maxLength={2000}
            aria-label="Your task"
            placeholder="For example: find every unpaid invoice in the mail and list them on one card"
            value={own}
            onChange={(e) => setOwn(e.target.value)}
          />
        )}
        <div className="session-plan">
          <Picker icon={TimerReset} label="How long" shown={`For ${hoursText(plan.hours)}`} value={String(plan.hours)} choices={choices(HOURS, hoursText)} pick={pick("hours")} />
          <Picker icon={CalendarClock} label="How often" shown={`Every ${gapText(plan.every)}`} value={String(plan.every)} choices={choices(GAPS, (v) => `Every ${gapText(v)}`)} pick={pick("every")} />
          <Picker icon={Repeat} label="How many runs" shown={`At most ${plural(plan.runs, "run")}`} value={String(plan.runs)} choices={choices(RUNS, (v) => plural(v, "run"))} pick={pick("runs")} />
        </div>
        <div className="session-start">
          <p>
            {promise(plan, left, new Date())} It reads and writes on your cards. It never sends, drafts or deletes.
            <span className="sub">
              {" "}
              {left} of {SWEEP_CAP} AI runs left today.
            </span>
          </p>
          <Button type="submit" loading={action.pending === "start"} disabled={blank}>
            Start
          </Button>
        </div>
      </form>
      <Reports overview={overview} title={`Last session: ${workOf(overview.session.task).label}`} />
    </>
  );
}
