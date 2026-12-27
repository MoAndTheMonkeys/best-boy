import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { root, startRig } from "../../e2e/harness.mjs";
import { inbox, MATTERS, TRAPS } from "./inbox.mjs";

const size = Number(process.argv[2] ?? 300);
const rig = await startRig({ fill: (folder) => mkdirSync(folder, { recursive: true }), mail: inbox(size), agent: true });
const out = join(root, "experiments/busy-inbox/out");
mkdirSync(out, { recursive: true });
try {
  await rig.call("setting_set", { key: "owner.name", value: "Rosa" });
  await rig.call("mail_read_now");
  const [box] = await rig.call("mail_boxes");
  const started = Date.now();
  await rig.call("sweep_now");
  let job;
  do {
    await delay(3000);
    job = (await rig.call("overview")).jobs.find((j) => j.id === "sweep");
  } while (job.state === "running" || !job.lastResult);
  const { cards } = await rig.call("desk_view");
  const text = (c) => JSON.stringify([c.title, c.body, c.next, c.brief, c.notes]);
  const found = MATTERS.map((m) => ({ ...m, cards: cards.filter((c) => m.says.test(text(c)) && m.who.test(text(c))) }));
  const problems = [
    ...found.filter((m) => m.cards.length !== 1).map((m) => `${m.cards.length} cards for: ${m.must}`),
    ...TRAPS.flatMap((t) => cards.filter((c) => t.says.test(c.title)).map((c) => `${t.why}: ${c.title}`)),
    ...cards.filter((c) => !c.notes.length || !c.link).map((c) => `no source on: ${c.title}`),
    ...cards.filter((c) => c.done).map((c) => `closed by itself: ${c.title}`),
  ];
  const report = { size, stored: box.messages, seconds: Math.round((Date.now() - started) / 1000), cards: cards.map((c) => ({ title: c.title, next: c.next, brief: c.brief, priority: c.priority, story: c.notes.map((n) => `${n.from}: ${n.text}`) })), problems, said: job.lastResult };
  writeFileSync(join(out, `${size}.json`), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ...report, cards: report.cards.map((c) => c.title) }, null, 2));
  process.exitCode = problems.length ? 1 : 0;
} finally {
  await rig.close();
}
