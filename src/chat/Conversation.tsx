import { useEffect, useMemo, useRef, useState } from "react";
import { ListChecks } from "lucide-react";
import { IconButton } from "../core/ui";
import { COMMANDS } from "./commands";
import Composer from "./Composer";
import { Engine } from "./engine";
import MessageList from "./MessageList";
import ModelPicker from "./ModelPicker";
import { ASTRA, backupModel, modelName, useRoute } from "./models";
import { useRun } from "./useRun";
import type { PatchTab, Tab } from "./useTabs";
import { useThread } from "./useThread";
import WorkflowRecovery from "./WorkflowRecovery";
import Workflows from "./Workflows";
import type { Checkpoint } from "./workflow";
import "./chat.css";

interface ConversationProps {
  tab: Tab;
  visible: boolean;
  defaultModel: string;
  scope: string;
  height: number;
  onCards: () => void;
  patch: PatchTab;
  notify: () => void;
}

function useScope({ id, ts, taskScope }: Tab, deskScope: string) {
  const key = "assistant.scope." + id;
  const [pinned, setPinned] = useState(() => localStorage.getItem(key) ?? (ts ? "" : null));
  const task = id.startsWith("task-");
  const selected = task ? taskScope || pinned || `Task ID ${id.slice(5)}` : (pinned ?? deskScope);
  const pin = (scope: string) => {
    localStorage.setItem(key, scope);
    setPinned(scope);
  };
  return { selected, pin, fixed: task };
}

export default function Conversation({ tab, visible, defaultModel, scope: deskScope, height, onCards, patch, notify }: ConversationProps) {
  const { id, busy = false, refresh, unsaved } = tab;
  const engine = useMemo(() => new Engine(id), [id]);
  const { selected, pin, fixed } = useScope(tab, deskScope);
  const thread = useThread(id, !tab.ts && !fixed, patch);
  const [choice, changeRoute] = useRoute(id);
  const [input, setInput] = useState(tab.initial ?? "");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const { msgs, loaded, reload, checkpoint, workflowError } = thread;
  const backup = backupModel(id);

  const { run, stop, model, status } = useRun({
    id,
    engine,
    thread,
    onCards,
    onBusy: (on) => {
      patch(id, { busy: on });
      if (!on && !visibleRef.current) notify();
    },
  });

  useEffect(() => {
    if (!refresh || busy || unsaved) return;
    reload();
    patch(id, { refresh: undefined });
    engine.reset();
  }, [refresh, busy, unsaved, reload, engine, id, patch]);

  const send = (prompt: string, job?: Checkpoint) => {
    if (!prompt || busy || !loaded) return;
    const scope = job?.scope ?? selected;
    if (scope !== selected) engine.reset();
    pin(scope);
    if (!msgs.length && !fixed) patch(id, { title: prompt.slice(0, 84) });
    setLibraryOpen(false);
    void run(prompt, scope, job);
  };
  const sendInput = () => {
    if (!input.trim() || busy || !loaded) return;
    setInput("");
    send(input.trim());
  };

  if (libraryOpen)
    return (
      <Workflows
        visible={visible}
        input={input}
        close={() => setLibraryOpen(false)}
        run={(workflow) => send(workflow.name, { workflow, scope: selected, status: "running", outputs: workflow.steps.map(() => null) })}
        insert={(text) => {
          setInput(text);
          setLibraryOpen(false);
        }}
      />
    );
  if (!visible) return null;
  return (
    <>
      <MessageList
        thread={thread}
        status={busy ? status : null}
        empty={
          <div className="as-empty">
            <strong>Quick starts</strong>
            <div className="as-starts">
              {COMMANDS.map((c) => (
                <button
                  key={c.cmd}
                  className="chip"
                  onClick={() => {
                    setInput(c.text);
                    area.current?.focus();
                  }}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        }
      >
        <WorkflowRecovery thread={thread} busy={busy} resume={(job) => send(job.workflow.name, job)} />
      </MessageList>
      <Composer
        area={area}
        value={input}
        onChange={setInput}
        onSend={sendInput}
        onStop={stop}
        lastSent={() => msgs.filter((m) => m.role === "me").pop()?.text}
        busy={busy}
        ready={loaded}
        height={height}
      >
        <select
          aria-label="Request scope"
          title={selected || "All projects"}
          value={selected}
          disabled={busy || fixed}
          onChange={(e) => {
            pin(e.target.value);
            engine.reset();
          }}
        >
          {selected && selected !== deskScope && <option value={selected}>{selected}</option>}
          {deskScope && <option value={deskScope}>{deskScope}</option>}
          <option value="">All projects</option>
        </select>
        <ModelPicker
          label="Model for this conversation"
          disabled={busy}
          value={choice.model}
          inherit={modelName(defaultModel) + " · Default"}
          effort={choice.effort}
          onEffort={(value) => changeRoute("effort", value)}
          onSelect={(value) => changeRoute("model", value)}
        />
        <IconButton icon={ListChecks} label="Skills & workflows" onClick={() => setLibraryOpen(true)} disabled={busy || !loaded || !!checkpoint || !!workflowError} />
      </Composer>
      {(model || backup || (choice.model || defaultModel) === ASTRA) && (
        <div className="route-notes">
          {model && <small title="Latest provider report or requested model">{model}</small>}
          {backup && <small>Backup · {modelName(backup)}</small>}
          {(choice.model || defaultModel) === ASTRA && <small>OpenAI receives recent messages, board context and tool results.</small>}
        </div>
      )}
    </>
  );
}
