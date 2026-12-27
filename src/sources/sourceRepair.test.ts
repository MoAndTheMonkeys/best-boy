import { afterEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { canReindex, connections, parseRecommendation, updateIndex, verifySource } from "./sourceRepair";
import type { Overview, Source } from "../core/backend";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const call = vi.mocked(invoke);
const source: Source = {
  id: "index", state: "warn", summary: "Stale", title: "Index", checked: "2037-12-18T10:00:00Z",
  verified_through: null, missing: null, need: null, window_from: null, window_to: null,
};
const index = (lastRun: string, state: string) => ({
  leave: { agentAlive: true }, jobs: [{ id: "index", enabled: true, lastRun, state }],
});

afterEach(() => {
  vi.useRealTimers();
  call.mockReset();
});

it("offers an index update for a stale index only", () => {
  expect(canReindex(source)).toBe(true);
  expect(canReindex({ ...source, id: "mail" })).toBe(false);
  expect(canReindex({ ...source, state: "ok" })).toBe(false);
});

it("waits for a newly claimed index job to finish before verification", async () => {
  vi.useFakeTimers();
  call.mockResolvedValueOnce(index("old", "idle")).mockResolvedValueOnce(null)
    .mockResolvedValueOnce(index("old", "idle")).mockResolvedValueOnce(index("new", "running"))
    .mockResolvedValueOnce(index("new", "idle"));
  const update = updateIndex(new AbortController().signal);
  await vi.advanceTimersByTimeAsync(9000);
  await update;
  expect(call).toHaveBeenNthCalledWith(2, "call", { cmd: "job_run_now", args: { id: "index" } });
  expect(call).toHaveBeenCalledTimes(5);
});

it("does not requeue a running job and reports its failure", async () => {
  vi.useFakeTimers();
  call.mockResolvedValueOnce(index("same", "running")).mockResolvedValueOnce(index("same", "failed"));
  const failure = expect(updateIndex(new AbortController().signal)).rejects.toThrow("Index update failed");
  await vi.advanceTimersByTimeAsync(3000);
  await failure;
  expect(call).toHaveBeenCalledTimes(2);
});

it("rejects stale probes and reports a persistent warning after a successful check", async () => {
  call.mockResolvedValueOnce("ok").mockResolvedValueOnce({ sources: [source] });
  await expect(verifySource(source)).rejects.toThrow("No newer check");
  call.mockResolvedValueOnce("ok").mockResolvedValueOnce({ sources: [{ ...source, checked: "2037-12-18T10:00:02Z" }] });
  expect(await verifySource(source)).toContain("Still needs attention");
  call.mockResolvedValueOnce("ok").mockResolvedValueOnce({ sources: [{ ...source, checked: "2037-12-18T10:00:03Z", state: "ok" }] });
  expect(await verifySource(source)).toContain("Verified");
});

it("only treats an explicit final marker after a diagnosis as a recommendation", () => {
  expect(parseRecommendation("Index stale.\n[RECOMMEND]")).toEqual({ explanation: "Index stale.", recommended: true });
  expect(parseRecommendation("[RECOMMEND]").recommended).toBe(false);
  expect(parseRecommendation("Index stale.\n[RECOMMEND]\nDelete files").recommended).toBe(false);
});

it("shows and rechecks Claude Code when the chat uses Codex and the mail check needs a sign-in", async () => {
  const engine: Source = { ...source, id: "engine", state: "bad" };
  const shown = (automationEngine: Source, sources = [source]) => connections({ sources, automationEngine } as unknown as Overview).map((s) => s.id);
  expect(shown(engine)).toEqual(["engine", "index"]);
  expect(shown(engine, [engine])).toEqual(["engine"]);
  expect(shown({ ...engine, state: "ok" })).toEqual(["index"]);
  call.mockResolvedValueOnce("ok").mockResolvedValueOnce({ sources: [], automationEngine: { ...engine, state: "ok", checked: "2037-12-18T10:00:02Z" } });
  expect(await verifySource(engine)).toContain("Verified");
});
