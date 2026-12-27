import { useState } from "react";
import { Play, Plus } from "lucide-react";
import { Button } from "../core/ui";
import { plural } from "../core/model";
import PanelPage from "./PanelPage";
import { STARTERS } from "./starters";
import WorkflowEditor from "./WorkflowEditor";
import { isWorkflow, newStep, type Workflow } from "./workflow";

const KEY = "assistant.workflows";

function library(): Workflow[] {
  const items = JSON.parse(localStorage.getItem(KEY) ?? "[]");
  if (!Array.isArray(items) || !items.every(isWorkflow)) throw new Error("Invalid saved skills");
  return items;
}

function savedItems() {
  try {
    return library();
  } catch {
    return null;
  }
}

function Steps({ workflow: { steps } }: { workflow: Workflow }) {
  return (
    <details>
      <summary>{plural(steps.length, "step")}</summary>
      <ol>
        {steps.map((step, i) => (
          <li key={i} dir="auto">
            {step.delegate && <b>{step.parallel ? "Parallel delegate (read-only) · " : "Read-only delegate · "}</b>}
            {step.prompt}
          </li>
        ))}
      </ol>
    </details>
  );
}

interface WorkflowsProps {
  visible: boolean;
  input: string;
  close: () => void;
  run: (workflow: Workflow) => void;
  insert: (prompt: string) => void;
}

export default function Workflows({ visible, input, close, run, insert }: WorkflowsProps) {
  const [items, setItems] = useState(savedItems);
  const [draft, setDraft] = useState<Workflow>();
  const [error, setError] = useState("");
  const store = (item: Workflow, remove = false) => {
    try {
      const others = library().filter((other) => other.id !== item.id);
      const next = remove ? others : [item, ...others];
      localStorage.setItem(KEY, JSON.stringify(next));
      setItems(next);
      setDraft(undefined);
      setError("");
    } catch (e) {
      setError(String(e));
    }
  };

  if (!visible) return null;
  return (
    <PanelPage title="Skills & workflows" className="workflows" close={close}>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!items ? (
        <p className="error" role="alert">
          Could not read saved skills.
        </p>
      ) : draft ? (
        <WorkflowEditor
          draft={draft}
          change={setDraft}
          save={store}
          cancel={() => setDraft(undefined)}
          remove={items.some((item) => item.id === draft.id) ? () => store(draft, true) : undefined}
        />
      ) : (
        <>
          <Button size="small" kind="secondary" icon={Plus} onClick={() => setDraft({ id: crypto.randomUUID(), name: "", steps: [newStep(input)] })}>
            New skill
          </Button>
          {items.length > 0 && (
            <section aria-label="Your skills">
              <h3>Yours</h3>
              {items.map((item) => (
                <div key={item.id} className="workflow-row">
                  <strong dir="auto">{item.name}</strong>
                  <Steps workflow={item} />
                  <div className="as-starts">
                    <button className="chip" onClick={() => run(item)}>
                      <Play size={12} aria-hidden /> Run {plural(item.steps.length, "step")}
                    </button>
                    {item.steps.length === 1 && !input && (
                      <button className="chip" onClick={() => insert(item.steps[0].prompt)}>
                        Insert
                      </button>
                    )}
                    <button className="chip" onClick={() => setDraft(item)}>
                      Edit
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}
          <section aria-label="Ready workflows">
            <h3>Ready to use</h3>
            {STARTERS.map(({ about, workflow }) => (
              <div key={workflow.id} className="workflow-row">
                <strong>{workflow.name}</strong>
                <p>{about}</p>
                <Steps workflow={workflow} />
                <div className="as-starts">
                  <button className="chip" aria-label={`Run ${workflow.name}`} onClick={() => run(workflow)}>
                    <Play size={12} aria-hidden /> Run
                  </button>
                  <button className="chip" aria-label={`Copy and edit ${workflow.name}`} onClick={() => setDraft({ ...workflow, id: crypto.randomUUID() })}>
                    Copy and edit
                  </button>
                </div>
              </div>
            ))}
          </section>
          <p>Runs use this chat’s scope and leave your unsent message in place. Your skills are saved on this device.</p>
        </>
      )}
    </PanelPage>
  );
}
