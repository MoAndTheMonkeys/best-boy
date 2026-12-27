import { useState } from "react";
import { History, Pause, Pencil, Play, RotateCcw, Trash2 } from "lucide-react";
import * as api from "../core/backend";
import { ago, when } from "../core/model";
import { IconButton } from "../core/ui";
import { formatCadence, isCustomJob, jobStatus, parseCustomSpec } from "./autonomy";
import ScheduleForm from "./ScheduleForm";
import type { Action } from "./useAction";

type Expanded = "edit" | "history" | null;

function dotState(job: api.Job, alive: boolean) {
  if (!alive || !job.enabled) return "off";
  if (job.state === "failed") return "bad";
  if (job.state === "running") return "running";
  return job.state === "due" || job.state === "waiting" ? "warn" : "ok";
}

export default function JobRow({ job, overview, action }: { job: api.Job; overview: api.Overview; action: Action }) {
  const [expanded, setExpanded] = useState<Expanded>(null);
  const [confirming, setConfirming] = useState(false);
  const alive = overview.leave.agentAlive;
  const recurring = job.kind === "recurring";
  const running = job.state === "running";
  const custom = isCustomJob(job);
  const spec = custom ? parseCustomSpec(job.detail) : null;
  const runs = overview.runs.filter((r) => r.job_id === job.id).slice(0, 5);
  const busy = !!action.pending;
  const act = (run: () => Promise<unknown>) => void action.run(job.id, run);
  const toggle = (view: Expanded) => setExpanded(expanded === view ? null : view);
  const next = job.kind === "once" ? job.at : alive && job.enabled && !running ? job.nextRun : null;

  return (
    <tbody data-job={job.id}>
      <tr>
        <th scope="row">
          <span className={`job-dot s-${dotState(job, alive)}`} />
          <span className="job-name" dir="auto" title={job.title}>
            {job.title}
          </span>
          {spec && <span className="pill">{spec.mode === "prompt" ? "AI" : "Notify"}</span>}
        </th>
        <td>{recurring ? formatCadence(job.everyMin) : "Once"}</td>
        <td title={when(job.lastRun)}>{recurring && (job.lastRun ? `${ago(job.lastRun)} · ${job.runCount}×` : "Never")}</td>
        <td title={when(next)}>{when(next)}</td>
        <td className={job.state === "failed" ? "error" : undefined}>{jobStatus(job, alive)}</td>
        <td className="job-actions">
          {recurring && job.enabled && <IconButton icon={Play} label="Run now" disabled={!alive || running || busy} onClick={() => act(() => api.jobRunNow(job.id))} />}
          {job.id !== "sweep" && (recurring || job.state === "idle") && (
            <IconButton
              icon={job.enabled ? Pause : RotateCcw}
              label={job.enabled ? "Pause" : "Resume"}
              disabled={busy}
              onClick={() => act(() => api.jobControl(job.id, job.enabled ? "pause" : "resume"))}
            />
          )}
          {spec && <IconButton icon={Pencil} label="Edit" aria-expanded={expanded === "edit"} disabled={busy || running} onClick={() => toggle("edit")} />}
          {runs.length > 0 && <IconButton icon={History} label={`History (${runs.length})`} aria-expanded={expanded === "history"} onClick={() => toggle("history")} />}
          {(job.kind === "once" || custom) && !running && !confirming && <IconButton icon={Trash2} label="Delete" onClick={() => setConfirming(true)} />}
        </td>
      </tr>
      {(spec || job.lastResult) && (
        <tr className="job-note">
          <td colSpan={6}>
            {spec && <p dir="auto">{spec.body}</p>}
            {job.lastResult && (
              <p title={job.lastResult} className={job.state === "failed" ? "error" : undefined}>
                {job.lastResult}
              </p>
            )}
          </td>
        </tr>
      )}
      {confirming && !running && (
        <tr className="job-more">
          <td colSpan={6}>
            <div className="form-row">
              <span>Delete this {custom ? "schedule" : "reminder"}?</span>
              <button className="chip error" disabled={busy} onClick={() => act(() => api.jobCancel(job.id))}>
                Confirm delete
              </button>
              <button className="chip" disabled={busy} onClick={() => setConfirming(false)}>
                Keep
              </button>
            </div>
          </td>
        </tr>
      )}
      {expanded === "edit" && spec && (
        <tr className="job-more">
          <td colSpan={6}>
            <ScheduleForm
              initial={{ title: job.title, everyMin: job.everyMin ?? 60, ...spec }}
              submitLabel="Save changes"
              saving={action.pending === job.id}
              submit={(draft) =>
                void action.run(job.id, () => api.call("job_custom_update", { id: job.id, ...draft })).then((ok) => {
                  if (ok) setExpanded(null);
                })
              }
              cancel={() => setExpanded(null)}
            />
          </td>
        </tr>
      )}
      {expanded === "history" && (
        <tr className="job-more">
          <td colSpan={6}>
            <ul className="job-history">
              {runs.map((r, i) => (
                <li key={`${r.started}-${i}`}>
                  <span className={`job-dot s-${r.ok === false ? "bad" : "ok"}`} />
                  <span>{when(r.started)}</span>
                  <span className="sub" dir="auto">
                    {r.summary ?? (r.ok ? "Completed" : "Failed")}
                  </span>
                </li>
              ))}
            </ul>
          </td>
        </tr>
      )}
    </tbody>
  );
}
