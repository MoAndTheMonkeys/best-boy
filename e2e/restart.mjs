import { execFileSync, spawn } from "node:child_process";
import { join } from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { startRig } from "./harness.mjs";

const rig = await startRig();
const workers = [];
const sql = query => execFileSync("sqlite3", ["-cmd", ".timeout 5000", join(rig.env.BEST_BOY_DATA_DIR, "state.db"), query], {encoding:"utf8"}).trim();
function start() {
  const child = spawn(rig.binary, ["--agent"], { env: rig.env, stdio: "ignore" });
  workers.push(child);
  return child;
}
async function stop(child) {
  if (child.exitCode !== null || child.signalCode) return;
  const done = once(child, "exit");
  child.kill("SIGKILL");
  await done;
}
async function until(check, message) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await delay(60);
  }
  assert.fail(message);
}
try {
  await rig.call("overview");
  const job = await rig.call("job_custom_add", {title:"Interrupted fixture",mode:"notify",body:"Test",everyMin:60});
  sql("update jobs set enabled=0;");
  const first = start();
  const owner = () => Number(sql("select pid from heartbeat where who='agent'"));
  await until(() => owner() === first.pid, "first owner missing");
  const second = start();
  await until(() => second.exitCode !== null, "duplicate helper started");
  assert.equal(owner(),first.pid);
  sql("update jobs set state='running',last_run=strftime('%Y-%m-%dT%H:%M:%fZ','now'),next_run='2000-01-01T00:00:00Z' where id='index' or id like 'custom-%'; update jobs set enabled=1 where id='index';");
  await stop(first);
  const next = start();
  await until(() => owner() === next.pid && sql("select count(*) from runs where job_id='index' and ok=1") === "1","index did not restart");
  const after = await rig.call("overview");
  const interrupted = after.jobs.find(j => j.id === job.id);
  assert.equal(interrupted.state,"failed");
  assert.equal(interrupted.enabled,false);
  assert.match(interrupted.lastResult,/interrupted/i);
  assert.equal(interrupted.runCount,1);
  assert.equal(after.jobs.find(j=>j.id==="index").state,"idle");
  console.log("ok   single helper, recovery after forced exit, no replay of interrupted notification");
} finally {
  for (const child of workers) await stop(child);
  await rig.close();
}
