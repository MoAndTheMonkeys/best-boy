import * as api from "../core/backend";

export function canReindex(s: api.Source) {
  return api.needsFix(s) && s.id === "index";
}

export async function updateIndex(signal: AbortSignal) {
  const before = await api.overview();
  if (!before.leave.agentAlive) throw Error("Start the background helper in Autonomous before updating the index.");
  const job = before.jobs.find(j => j.id === "index");
  if (!job?.enabled) throw Error("Resume the index job in Autonomous first.");
  signal.throwIfAborted();
  if (job.state !== "running") await api.jobRunNow("index");
  for (let i = 0; i < 120; i++) {
    await new Promise(resolve => setTimeout(resolve, 3000));
    signal.throwIfAborted();
    const current = (await api.overview()).jobs.find(j => j.id === "index");
    if (!current?.enabled) throw Error("Index job unavailable. Check Autonomous.");
    if (current.state === "running" || (job.state !== "running" && current.lastRun === job.lastRun)) continue;
    if (current.state !== "idle") throw Error(current.lastResult || "Index update failed.");
    return;
  }
  throw Error("Index update unconfirmed. Check progress in Autonomous, then recheck here.");
}

export function connections({ sources, automationEngine: engine }: api.Overview) {
  if (engine.state === "ok" || sources.some((s) => s.id === engine.id)) return sources;
  return [{ ...engine, title: "Mail checks · Claude Code" }, ...sources];
}

export async function verifySource(s: api.Source) {
  await api.checkNow();
  const now = await api.overview();
  const next = [...now.sources, now.automationEngine].find(x => x?.id === s.id);
  if (!next || !(Date.parse(next.checked) > Date.parse(s.checked))) throw Error("No newer check available. Retry in a moment.");
  const status = next.state === "ok" ? "Verified" : next.state === "off" ? "Off, unable to verify" : "Still needs attention";
  return `${status} · ${next.summary}`;
}

export function parseRecommendation(answer: string) {
  const marker = "\n[RECOMMEND]";
  const recommended = answer.endsWith(marker) && !!answer.slice(0, -marker.length).trim();
  return { recommended, explanation: recommended ? answer.slice(0, -marker.length) : answer };
}
