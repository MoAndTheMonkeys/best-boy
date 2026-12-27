import type { ThreadState } from "./useThread";
import type { Checkpoint } from "./workflow";

export default function WorkflowRecovery({ thread, busy, resume }: { thread: ThreadState; busy: boolean; resume: (job: Checkpoint) => void }) {
  const { checkpoint: job, workflowError, dismissing, dismissWorkflow, loaded } = thread;
  return (
    <>
      {workflowError && (
        <div className="msg error" role="alert">
          {workflowError}
          <button className="chip" disabled={dismissing || busy || !loaded} onClick={() => void dismissWorkflow()}>
            Clear saved progress
          </button>
        </div>
      )}
      {job && !busy && (
        <div className="workflow-resume">
          <strong dir="auto">
            {job.workflow.name} · {job.scope || "All projects"}
          </strong>
          {job.status === "running" && <span>Interrupted before completion.</span>}
          <details>
            <summary>
              {job.outputs.filter(Boolean).length} of {job.outputs.length} steps saved
            </summary>
            <ol>
              {job.workflow.steps.map((step, i) => (
                <li key={i} dir="auto">
                  {job.outputs[i] ? "Saved" : "Pending"} · {step.prompt}
                </li>
              ))}
            </ol>
          </details>
          <span>Check for changes already made. Only unfinished steps will run.</span>
          <div className="as-starts">
            <button className="chip" disabled={dismissing} onClick={() => resume({ ...job, outputs: [...job.outputs] })}>
              Retry from step {job.outputs.indexOf(null) + 1}
            </button>
            <button className="chip" disabled={dismissing} onClick={() => void dismissWorkflow()}>
              Dismiss workflow
            </button>
          </div>
        </div>
      )}
    </>
  );
}
