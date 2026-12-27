import { expect, it } from "vitest";
import { isWorkflow, restoreCheckpoint, runWorkflow, type Checkpoint } from "./workflow";

function plan(): Checkpoint {
  const steps = ["Start", "A", "B", "C", "Finish"].map((prompt, i) => {
    const delegate = i > 0 && i < 4;
    return { prompt, delegate, parallel: delegate };
  });
  return {
    workflow: { id: "weekly", name: "Weekly", steps },
    outputs: steps.map(() => null),
    status: "running",
    scope: "Harbour Garden",
  };
}

it("runs at most two delegates, shares the previous answer and joins results in step order", async () => {
  const job = plan();
  const requests: string[] = [];
  const snapshots: Checkpoint[] = [];
  let writers = 0;
  let active = 0;
  let peak = 0;
  await runWorkflow(job, async (value) => {
    expect(++writers).toBe(1);
    await Promise.resolve();
    snapshots.push(JSON.parse(value));
    writers--;
  }, () => false, async (i, prompt) => {
    requests[i] = prompt;
    peak = Math.max(++active, peak);
    if (i === 1) await Promise.resolve();
    await Promise.resolve();
    active--;
    return "answer " + i;
  });
  expect(peak).toBe(2);
  expect(snapshots[2].outputs).toEqual(["answer 0", null, "answer 2", null, null]);
  expect(snapshots[3].outputs).toEqual(["answer 0", "answer 1", "answer 2", null, null]);
  for (const prompt of requests.slice(1, 4)) expect(prompt).toMatch(/"answer 0"$/);
  expect(requests[4]).toMatch(/answer 1.*answer 2.*answer 3/);
  expect(job.status).toBe("complete");
});

it("retains successful siblings and waits for explicit retry after failure", async () => {
  const job = plan();
  let record = "";
  const save = async (value: string) => { record = value; };
  await expect(runWorkflow(job, save, () => false, async (i) => {
    if (i === 1) throw new Error("offline");
    return "answer " + i;
  })).rejects.toThrow("offline");
  const restored = restoreCheckpoint(record);
  if (!restored) throw new Error("Missing checkpoint");
  expect(restored.outputs).toEqual(["answer 0", null, "answer 2", null, null]);
  const retried: number[] = [];
  await runWorkflow(restored, save, () => false, async (i) => {
    retried.push(i);
    return "answer " + i;
  });
  expect(retried).toEqual([1, 3, 4]);
});

it("accepts a sequential definition and rejects parallel parent sessions", () => {
  const workflow = { ...plan().workflow, steps: [{ prompt: "Brief", delegate: false }] };
  expect(isWorkflow(workflow)).toBe(true);
  expect(isWorkflow({ ...workflow, steps: [{ ...workflow.steps[0], parallel: true }] })).toBe(false);
});

it("does not start the next step if progress cannot be saved", async () => {
  const started: number[] = [];
  await expect(runWorkflow(plan(), async () => {
    if (started.length) throw new Error("disk full");
  }, () => false, async (i) => {
    started.push(i);
    return "answer";
  })).rejects.toThrow("disk full");
  expect(started).toEqual([0]);
});

it.each(["transient", "large"])("clears finished work across reload after a %s save problem", async failure => {
  const job = plan();
  const parallel = failure === "transient";
  job.workflow.steps = parallel ? job.workflow.steps.slice(1, 3) : job.workflow.steps.slice(-1);
  job.outputs = job.workflow.steps.map(() => null);
  let row: string | null = null;
  let writes = 0;
  const save = async (value: string) => {
    writes++;
    if ((parallel && writes === 2) || value.length > 4 * 1024 * 1024) throw new Error("save rejected");
    row = JSON.parse(value).status === "complete" ? null : value;
  };
  await runWorkflow(job, save, () => false, async () => parallel ? "answer" : "a".repeat(4 * 1024 * 1024));
  expect(job.status).toBe("complete");
  expect(restoreCheckpoint(row)).toBeUndefined();
});

it("retries a failed completion delete once without replaying the step", async () => {
  const job = plan();
  job.outputs.fill("done", 0, 4);
  let clears = 0;
  let runs = 0;
  let stored: string | null = null;
  await runWorkflow(job, async value => {
    if (JSON.parse(value).status === "complete") {
      if (++clears === 1) throw new Error("database busy");
      stored = null;
    } else stored = value;
  }, () => false, async () => { runs++; return "finished"; });
  expect(clears).toBe(2);
  expect(runs).toBe(1);
  expect(restoreCheckpoint(stored)).toBeUndefined();
});

it("stops before the next step when a non-final result exceeds the checkpoint limit", async () => {
  const started: number[] = [];
  await expect(runWorkflow(plan(), async value => {
    if (new TextEncoder().encode(value).length > 4 * 1024 * 1024) throw new Error("too large");
  }, () => false, async i => {
    started.push(i);
    return "a".repeat(4 * 1024 * 1024);
  })).rejects.toThrow("too large");
  expect(started).toEqual([0]);
});
