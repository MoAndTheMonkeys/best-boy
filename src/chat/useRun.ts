import { useRef, useState } from "react";
import * as api from "../core/backend";
import { plural } from "../core/model";
import { Engine } from "./engine";
import { limitTo, runTurn } from "./turn";
import type { ThreadState } from "./useThread";
import { type Checkpoint, runWorkflow } from "./workflow";

interface RunOptions {
  id: string;
  engine: Engine;
  thread: ThreadState;
  onCards: () => void;
  onBusy: (busy: boolean) => void;
}

export function useRun({ id, engine, thread, onCards, onBusy }: RunOptions) {
  const [activity, setActivity] = useState("");
  const [progress, setProgress] = useState("");
  const [model, setModel] = useState("");
  const running = useRef(false);
  const stopped = useRef(false);
  const workers = useRef(new Set<Engine>());
  const { add, saved, setFailure, setCheckpoint, setWorkflowError } = thread;

  const turn = async (worker: Engine, prompt: string, scope: string, prefix = "") => {
    workers.current.add(worker);
    try {
      return await runTurn(worker, limitTo(scope, prompt), prefix, {
        stopped: () => stopped.current,
        message: add,
        activity: setActivity,
        model: setModel,
        cards: onCards,
      });
    } finally {
      workers.current.delete(worker);
      if (!workers.current.size) setActivity("");
    }
  };

  const runSteps = async (job: Checkpoint) => {
    const { workflow, scope } = job;
    const count = workflow.steps.length;
    const active = new Set<number>();
    const report = () => setProgress(`${workflow.name} · Step ${[...active].join(" + ")}/${count}`);
    const step = async (i: number, request: string) => {
      const { parallel, delegate, prompt } = workflow.steps[i];
      active.add(i + 1);
      report();
      const role = parallel ? "Parallel delegate" : delegate ? "Delegate" : "Assistant";
      add({ role: "tool", text: `${workflow.name} · Step ${i + 1}/${count} · ${role} · ${prompt}` });
      try {
        await saved();
        if (stopped.current) return "";
        const result = await turn(delegate ? new Engine(id, true) : engine, request, scope, parallel ? `Step ${i + 1} · ` : "");
        if (result.failedTool) throw new Error("A tool failed. Check the result before retrying.");
        return result.answer;
      } finally {
        active.delete(i + 1);
        if (active.size) report();
      }
    };
    await runWorkflow(job, (value) => api.workflowSave(id, value), () => stopped.current, step);
    if (job.status !== "complete") return;
    add({ role: "tool", text: `${workflow.name} · Completed ${plural(count, "step")}` });
    setCheckpoint(undefined);
  };

  const pause = async (job: Checkpoint) => {
    job.status = "paused";
    add({ role: "tool", text: `${job.workflow.name} · Halted at step ${job.outputs.indexOf(null) + 1}` });
    try {
      await api.workflowSave(id, JSON.stringify(job));
      setCheckpoint({ ...job });
    } catch (e) {
      setCheckpoint(undefined);
      setWorkflowError("Cannot resume from saved progress. Check completed actions before starting again. " + String(e));
    }
  };

  const run = async (prompt: string, scope: string, job?: Checkpoint) => {
    if (running.current) return;
    running.current = true;
    stopped.current = false;
    onBusy(true);
    try {
      add({ role: "me", text: scope && prompt !== scope ? `${prompt}\n· ${scope}` : prompt });
      await saved();
      if (job) await runSteps(job);
      else if (!stopped.current) await turn(engine, prompt, scope);
    } catch (e) {
      if (job?.status === "complete") {
        setCheckpoint(undefined);
        setWorkflowError("All steps finished, but progress could not be cleared. Do not repeat this workflow. " + String(e));
      } else if (!stopped.current) add({ role: "error", text: String(e) });
    } finally {
      if (stopped.current) add({ role: "tool", text: "Stopped" });
      if (job?.outputs.includes(null)) await pause(job);
      setProgress("");
      await saved();
      running.current = false;
      onBusy(false);
    }
  };

  const stop = () => {
    stopped.current = true;
    for (const worker of workers.current) void worker.stop().catch((e) => setFailure(String(e)));
  };

  return { run, stop, model, status: [progress, activity || "Thinking"].filter(Boolean).join(" · ") };
}
