import { type ReactNode, useState } from "react";
import { Plus } from "lucide-react";
import * as api from "../core/backend";
import { Button, onWindows } from "../core/ui";
import { isCustomJob } from "./autonomy";
import JobRow from "./JobRow";
import ScheduleForm from "./ScheduleForm";
import { useAction } from "./useAction";

function JobTable({ jobs, overview, action }: { jobs: api.Job[]; overview: api.Overview; action: ReturnType<typeof useAction> }) {
  if (!jobs.length) return null;
  return (
    <table className="jobs">
      <thead>
        <tr>
          <th scope="col">Job</th>
          <th scope="col">Runs</th>
          <th scope="col">Last run</th>
          <th scope="col">Next run</th>
          <th scope="col">State</th>
          <th scope="col" aria-label="Actions" />
        </tr>
      </thead>
      {jobs.map((job) => (
        <JobRow key={job.id} job={job} overview={overview} action={action} />
      ))}
    </table>
  );
}

function Section({ title, tools, children }: { title: string; tools?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <div className="auto-section-head">
        <h2>{title}</h2>
        {tools}
      </div>
      {children}
    </section>
  );
}

export default function Jobs({ overview, refresh }: { overview: api.Overview; refresh: () => Promise<void> }) {
  const action = useAction(refresh);
  const [adding, setAdding] = useState(false);
  const [at, setAt] = useState("");
  const [text, setText] = useState("");
  const custom = overview.jobs.filter(isCustomJob);
  const builtIn = overview.jobs.filter((j) => j.kind === "recurring" && !isCustomJob(j));
  const reminders = overview.jobs.filter((j) => j.kind === "once" && j.state !== "done");

  const remind = async () => {
    if (!(await action.run("reminder", () => api.reminderAdd(at.replace("T", " "), text)))) return;
    setAt("");
    setText("");
  };

  return (
    <>
      {action.error && (
        <p role="alert" className="error">
          {action.error}
        </p>
      )}
      <Section title="Checks">
        <JobTable jobs={builtIn} overview={overview} action={action} />
      </Section>
      <Section
        title="Your schedules"
        tools={
          !adding && (
            <Button size="small" kind="secondary" icon={Plus} onClick={() => setAdding(true)}>
              New schedule
            </Button>
          )
        }
      >
        {adding && (
          <ScheduleForm
            submitLabel="Create schedule"
            saving={action.pending === "create"}
            submit={(draft) =>
              void action.run("create", () => api.call("job_custom_add", { ...draft })).then((ok) => {
                if (ok) setAdding(false);
              })
            }
            cancel={() => setAdding(false)}
          />
        )}
        {!custom.length && !adding && <p className="sub">No schedules of your own yet.</p>}
        <JobTable jobs={custom} overview={overview} action={action} />
      </Section>
      <Section title="Reminders">
        <JobTable jobs={reminders} overview={overview} action={action} />
        {onWindows ? (
          <p className="sub">Notification reminders are unavailable on Windows.</p>
        ) : (
          <div className="form-row">
            <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} aria-label="When" />
            <input className="grow" value={text} onChange={(e) => setText(e.target.value)} placeholder="What to remind you" dir="auto" aria-label="Reminder text" />
            <Button size="small" kind="secondary" loading={action.pending === "reminder"} disabled={!at || !text.trim()} onClick={() => void remind()}>
              Remind me
            </Button>
          </div>
        )}
      </Section>
    </>
  );
}
