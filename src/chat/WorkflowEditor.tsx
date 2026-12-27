import { Button } from "../core/ui";
import { newStep, type Step, type Workflow } from "./workflow";

interface EditorProps {
  draft: Workflow;
  change: (next: Workflow) => void;
  save: (next: Workflow) => void;
  cancel: () => void;
  remove?: () => void;
}

export default function WorkflowEditor({ draft, change, save, cancel, remove }: EditorProps) {
  const { name, steps } = draft;
  const setSteps = (next: Step[]) => change({ ...draft, steps: next });
  const update = (index: number, changes: Partial<Step>) => setSteps(steps.map((step, i) => (i === index ? { ...step, ...changes } : step)));
  return (
    <>
      <label className="field">
        Skill name
        <input dir="auto" value={name} onChange={(e) => change({ ...draft, name: e.target.value })} />
      </label>
      {steps.map((step, i) => (
        <div key={i} className="workflow-step">
          <label className="field">
            Step {i + 1}
            <textarea aria-label={`Step ${i + 1}`} dir="auto" rows={4} value={step.prompt} onChange={(e) => update(i, { prompt: e.target.value })} />
          </label>
          <label>
            <input type="checkbox" checked={step.delegate} onChange={(e) => update(i, { delegate: e.target.checked, parallel: false })} />
            Delegate step {i + 1}
          </label>
          {step.delegate && (
            <label>
              <input type="checkbox" checked={!!step.parallel} onChange={(e) => update(i, { parallel: e.target.checked })} />
              Run step {i + 1} in parallel
            </label>
          )}
          {steps.length > 1 && (
            <button className="link" onClick={() => setSteps(steps.filter((_, j) => j !== i))}>
              Remove step {i + 1}
            </button>
          )}
        </div>
      ))}
      <button className="chip" onClick={() => setSteps([...steps, newStep()])}>
        Add step
      </button>
      <p>
        Delegates start fresh sessions with this chat’s scope and read-only tools. Mark adjacent independent delegates to run together, two at a time. They
        share the same input. The next step gets all their answers in order. Use an assistant step for edits or drafts.
      </p>
      <div className="as-starts">
        <Button size="small" disabled={!name.trim() || steps.some((step) => !step.prompt.trim())} onClick={() => save({ ...draft, name: name.trim() })}>
          Save skill
        </Button>
        <Button size="small" kind="quiet" onClick={cancel}>
          Cancel
        </Button>
        {remove && (
          <details>
            <summary>Delete skill</summary>
            <button className="chip" onClick={remove}>
              Confirm deletion
            </button>
          </details>
        )}
      </div>
    </>
  );
}
