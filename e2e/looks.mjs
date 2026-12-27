import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { root, startRig } from "./harness.mjs";
import { faults } from "./legible.mjs";

const out = process.argv[2] ?? join(root, "evidence", "looks");
mkdirSync(out, { recursive: true });

function history() {
  const titles = ["Oil the gate", "Swap seeds with number 9", "Weigh the pumpkins", "Draw the frog pond", "Hang the bat box", "Sharpen the shears", "Ask about free mulch", "Paint the numbers on the beds", "Taste the first pears", "Sweep the greenhouse"];
  const projects = ["Harbour Garden", "School Courtyard", "Office"];
  const lines = [];
  const now = Date.now();
  for (let i = 0; i < 46; i++) {
    const daysAgo = Math.floor((i * 83) / 46) + (i % 3);
    const at = new Date(now - daysAgo * 86400000 - (i % 7) * 3600000);
    const due = new Date(at.getTime() + (i % 5 === 0 ? -2 : 1) * 86400000);
    lines.push(
      JSON.stringify({
        ts: at.toISOString(),
        card: `h-${i}`,
        action: "done",
        value: null,
        by: "me",
        snapshot: { title: titles[i % titles.length], project: projects[i % 3], due: due.toISOString().slice(0, 10), body: i % 4 === 0 ? "Made-up history item for the screenshots." : undefined },
      }),
    );
  }
  return lines;
}

const problems = [];

const css = readFileSync(join(root, "src/core/themes.css"), "utf8");
const palettes = ["light", "mid", "dark"].map((look) => {
  const body = css.split(`[data-theme="${look}"] {`)[1].split("}")[0];
  return new Map([...body.matchAll(/--([\w-]+): ([^;]+);/g)].map(([, name, value]) => [name, value]));
});
for (const palette of palettes) {
  assert.deepEqual([...palette.keys()].sort(), [...palettes[0].keys()].sort(), "every look sets every colour");
  for (const name of ["bg", "well", "paper", "surface", "surface-2", "surface-3", "hover", "line", "line-strong", "muted", "tick"]) {
    const [light, colour, hue] = palette.get(name).match(/[\d.]+/g).map(Number);
    assert.ok(light === 1 || (hue === 262 && colour > 0.01), `--${name} is the app's blue, not gray`);
  }
}
async function tour(look) {
  const rig = await startRig();
  const { page, call } = rig;
  const shot = async (name) => {
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(out, `${look}-${name}.png`) });
    problems.push(...(await faults(page)).map((fault) => `${look} ${name}: ${fault}`));
  };
  try {
    for (const l of history()) await call("append_event", { line: l });
    const imgs = [];
    for (const f of ["picture-b.png", "picture-a.png"]) imgs.push(await call("attach_image", { bytes: [...readFileSync(join(root, "fixtures/images", f))], ext: "png" }));
    const ev = (card, action, value, extra = {}) => JSON.stringify({ ts: new Date().toISOString(), card, action, value, by: "me", ...extra });
    await call("append_event", { line: ev("f-t1", "note", { text: "The hens have moved in: two pictures", images: imgs }) });
    await call("append_event", { line: ev("f-t1", "done", null, { snapshot: { title: "Give six hens a new home", project: "Harbour Garden" } }) });
    await call("check_now");

    await page.goto(rig.appUrl);
    await page.locator(".tile").first().waitFor();
    await page.getByRole("group", { name: "Look" }).getByRole("button", { name: look }).click();
    await shot("01-board");
    await page.locator('[data-card="f-d1"] .tile-title').click();
    await shot("02-message-draft");
    await page.keyboard.press("Escape");
    await page.locator('[data-card="f-d2"] .tile-title').click();
    await shot("03-email-draft");
    await page.keyboard.press("Escape");
    await page.locator('[data-card="f-x2"] .tile-title').click();
    await page.getByRole("button", { name: /^Story/ }).click();
    await shot("13-card-story");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Open the assistant" }).click();
    await shot("04-assistant-empty");
    await page.getByLabel("Message your assistant").fill("draft a message to Sara about v4");
    await page.getByLabel("Message your assistant").press("Enter");
    await page.locator(".msg.draft-msg").waitFor({ timeout: 10000 });
    await page.waitForTimeout(800);
    await shot("05-assistant-draft");
    await page.getByRole("button", { name: "Close the assistant" }).click();
    const go = (name) => page.locator(".side").getByRole("button", { name, exact: true }).click();
    await go("Mind");
    await page.locator("[data-node]").first().waitFor();
    await shot("09-mind");
    await go("Slate");
    await shot("10-slate");
    await page.getByRole("button", { name: "To-do list", exact: true }).click();
    await shot("11-todo");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Run the day" }).click();
    await page.getByRole("button", { name: /^Everything/ }).click();
    await shot("12-run");
    await page.keyboard.press("Escape");
    await go("Done");
    await page.locator(".post").first().waitFor();
    await shot("06-done");
    await go("Sources");
    await page.locator("[data-source]").first().waitFor();
    await shot("07-sources");
    await page.getByRole("button", { name: "Autonomous mode" }).click();
    await page.getByRole("dialog", { name: "Autonomous mode" }).waitFor();
    await shot("08-autonomous");
    await page.keyboard.press("Escape");
    await go("Board");
    await page.keyboard.press("n");
    await shot("14-new-task");
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1000, height: 640 });
    await shot("15-small-window");
    problems.push(...rig.errors.map((error) => `${look}: ${error}`));
    console.log(`${look}: every screen visited`);
  } finally {
    await rig.close();
  }
}

await Promise.all(["Dark", "Mid", "Bright"].map(tour));
console.log(out);
assert.deepEqual(problems, [], "every word, icon and choice box can be seen in every look");
