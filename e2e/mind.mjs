import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { ARABIC_PROJECT, BIGGEST, bigBoard, fillBig } from "./big-board.mjs";
import { startRig } from "./harness.mjs";

const CARD_PANEL = "[data-card-menu]";
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });

const ok = (what) => console.log(`ok   ${what}`);
const openMap = async (rig) => {
  rig.page.setDefaultTimeout(8000);
  await rig.page.goto(rig.appUrl);
  await rig.page.evaluate(() => localStorage.setItem("page", "mind"));
  await rig.page.reload();
  await rig.page.locator("[data-node]").first().waitFor();
  await rig.page.waitForTimeout(400);
};
const clashes = (page) =>
  page.evaluate(() => {
    const boxes = [...document.querySelectorAll("[data-box]")].map((el) => ({ id: el.dataset.box, r: el.getBoundingClientRect() }));
    const hit = (a, b) => a.left < b.right - 0.1 && b.left < a.right - 0.1 && a.top < b.bottom - 0.1 && b.top < a.bottom - 0.1;
    return boxes.flatMap((a, i) => boxes.slice(0, i).filter((b) => hit(a.r, b.r)).map((b) => `${a.id} on ${b.id}`));
  });
const outside = (page) =>
  page.evaluate(() => {
    const stage = document.querySelector(".mind").getBoundingClientRect();
    return [...document.querySelectorAll("[data-box]")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.left < stage.left || r.top < stage.top || r.right > stage.right || r.bottom > stage.bottom;
      })
      .map((el) => el.dataset.box);
  });
const spills = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll(".task, .project")].flatMap((box) => {
      const r = box.getBoundingClientRect();
      const out = (at) => at.width > 0 && (at.right > r.right + 0.5 || at.left < r.left - 0.5 || at.bottom > r.bottom + 0.5 || at.top < r.top - 0.5);
      return [...box.querySelectorAll("button, input, .task-due, .task-notes, .mark")].filter((el) => out(el.getBoundingClientRect())).map((el) => `${box.dataset.box}: ${el.className || el.tagName}`)
        .concat([...box.querySelectorAll(".task-due")].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => `${box.dataset.box}: ${el.textContent} is cut`));
    }),
  );
const faintOrTiny = (page, smallest) =>
  page.evaluate((least) => {
    const scale = new DOMMatrix(getComputedStyle(document.querySelector(".mind-layer")).transform).a;
    const brush = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
    const paint = (color) => {
      brush.clearRect(0, 0, 1, 1);
      brush.fillStyle = color;
      brush.fillRect(0, 0, 1, 1);
      return [...brush.getImageData(0, 0, 1, 1).data];
    };
    const light = (rgb) => rgb.slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const behind = (el) => {
      for (let at = el; at; at = at.parentElement) {
        const color = paint(getComputedStyle(at).backgroundColor);
        if (color[3] === 255) return color;
      }
      return [255, 255, 255, 255];
    };
    const texts = document.createTreeWalker(document.querySelector(".mind-layer"), NodeFilter.SHOW_TEXT);
    const bad = [];
    while (texts.nextNode()) {
      const el = texts.currentNode.parentElement;
      if (!texts.currentNode.data.trim() || !el.getClientRects().length) continue;
      const style = getComputedStyle(el);
      const [a, b] = [light(paint(style.color)), light(behind(el))].sort((x, y) => y - x);
      const ratio = (a + 0.05) / (b + 0.05);
      const size = parseFloat(style.fontSize) * scale;
      if (ratio < 4.5 || size < least) bad.push(`${texts.currentNode.data} ${ratio.toFixed(1)}:1 ${size.toFixed(1)}px`);
    }
    return bad;
  }, smallest);

async function everyday(rig) {
  const { page, call } = rig;
  const nodes = page.locator("[data-node]");
  const node = (id) => page.locator(`[data-node="${id}"]`);
  const project = (name) => page.locator(`[data-project="${name}"]`);
  const read = (name) => project(name).locator(".project-read");
  const transform = (locator) => locator.evaluate((el) => el.style.transform);
  const cards = async () => (await call("desk_view")).cards;
  const card = async (id) => (await cards()).find((c) => c.id === id);
  const press = (name) => page.getByRole("button", { name, exact: true }).click();
  const snap = async (name) => shots && (await page.waitForTimeout(400), await page.screenshot({ path: join(shots, `${name}.png`) }));
  const until = async (test, what) => {
    const end = Date.now() + 5000;
    while (!(await test())) {
      assert.ok(Date.now() < end, `${what} (timed out)`);
      await page.waitForTimeout(80);
    }
    ok(what);
  };
  const drag = async (locator, dx, dy) => {
    const box = await locator.boundingBox();
    const from = { x: box.x + box.width / 2, y: box.y + 3 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 4 });
    await page.mouse.move(from.x + dx, from.y + dy, { steps: 4 });
    await page.mouse.up();
  };

  await openMap(rig);

  const open = (await cards()).filter((c) => !c.done);
  const drawn = await nodes.evaluateAll((all) => all.map((el) => el.dataset.node));
  assert.deepEqual(drawn.sort(), open.map((c) => c.id).sort());
  ok(`every open card is on the map (${open.length})`);
  assert.deepEqual(await clashes(page), []);
  const stage = await page.locator(".mind").boundingBox();
  assert.deepEqual(await outside(page), []);
  assert.deepEqual(await spills(page), []);
  ok("the whole map fits on first open and nothing overlaps");
  await snap("mind");

  for (const [name, expected] of [["Lane", "One-word answers"], ["Day", "Today"], ["Project", "School Courtyard"]]) {
    await press(name);
    await project(expected).waitFor();
    assert.equal(await nodes.count(), open.length);
    assert.deepEqual(await clashes(page), []);
  }
  ok("project, lane and day each show every card without overlaps");
  await page.waitForTimeout(400);

  const camera = page.locator(".mind-layer");
  const zoom = async () => parseInt(await page.locator(".mind-zoom").innerText());
  const fitted = await zoom();
  await read("Harbour Garden").click();
  await node("f-t1").getByRole("checkbox").waitFor();
  await until(async () => (await zoom()) >= 90, "pressing a project brings its tasks to reading size");
  await page.waitForTimeout(400);
  let still = await transform(camera);
  await node("f-t1").getByRole("checkbox").click();
  await until(async () => (await card("f-t1"))?.done === true, "a tick on the map reaches the native desk");
  await until(async () => (await node("f-t1").count()) === 0, "a done card leaves the map");
  assert.equal(await transform(camera), still);
  await press("Fit");
  await page.waitForTimeout(400);
  await read("School Courtyard").click();
  await page.waitForTimeout(400);
  still = await transform(camera);
  await node("f-q1").getByRole("button", { name: "Grapes", exact: true }).click();
  await until(async () => (await card("f-q1"))?.answer === "Grapes", "an answer tapped on the map is written");
  await node("f-q1").getByRole("button", { name: "Grapes", exact: true }).waitFor({ state: "detached" });
  assert.equal(await transform(camera), still);
  ok("live changes leave the camera where it was");
  await read("School Courtyard").click();
  await until(async () => (await zoom()) < 90, "pressing the same project again shows the whole map");
  await page.waitForTimeout(400);

  await page.locator(".side-item.project", { hasText: "School Courtyard" }).click();
  const courtyard = (await cards()).filter((c) => !c.done && c.project === "School Courtyard").length;
  await until(async () => (await nodes.count()) === courtyard, "a project filter narrows the map");
  await page.locator(".side-item.project", { hasText: "All projects" }).click();
  await page.locator(".need", { hasText: "Decisions" }).click();
  await until(async () => (await nodes.count()) === 2, "a Needs-you number narrows the map");
  await press("Show every card");
  await page.waitForTimeout(400);

  await node("f-c1").locator(".mind-title").focus();
  await page.keyboard.press("Enter");
  await page.locator(CARD_PANEL).waitFor();
  await page.locator(CARD_PANEL).getByRole("button", { name: "Close", exact: true }).click();
  await node("f-w1").click({ position: { x: 4, y: 4 } });
  await page.locator(CARD_PANEL, { hasText: "The spare key from the caretaker" }).waitFor();
  await page.locator(CARD_PANEL).getByRole("button", { name: "Close", exact: true }).click();
  await node("f-w1").locator(".mind-title").click();
  await page.locator(CARD_PANEL).getByRole("button", { name: /^Priority/ }).click();
  await page.getByRole("dialog", { name: "Priority" }).getByRole("button", { name: "High" }).click();
  await until(async () => (await node("f-w1").getAttribute("data-priority")) === "High", "a priority set from the map shows on the map");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Board", exact: true }).click();
  await page.locator('.tile[data-card="f-w1"][data-priority="High"]').waitFor();
  await page.getByRole("button", { name: "Mind", exact: true }).click();
  await node("f-w1").waitFor();
  await page.waitForTimeout(400);
  ok("a task opens the board's own card menu, and what it changes shows on the board");

  const home = await transform(node("f-w1"));
  await drag(node("f-w1"), -130, 40);
  const moved = await transform(node("f-w1"));
  assert.notEqual(moved, home);
  assert.equal(await page.locator(CARD_PANEL).count(), 0);
  await page.reload();
  await node("f-w1").waitFor();
  assert.equal(await transform(node("f-w1")), moved);
  assert.deepEqual(await clashes(page), []);
  ok("a dragged task stays put after a reload and opens nothing");
  await snap("mind-dragged");

  const child = await transform(node("f-c1"));
  await drag(project("Harbour Garden"), 30, 60);
  assert.notEqual(await transform(node("f-c1")), child);
  ok("a dragged project carries its tasks");
  await press("Tidy up");
  assert.equal(await transform(node("f-w1")), home);
  ok("Tidy up puts the map back");
  await page.waitForTimeout(400);

  const before = await nodes.count();
  const office = (await cards()).filter((c) => !c.done && c.project === "Office").length;
  await page.getByRole("button", { name: "Collapse Office", exact: true }).click();
  await until(async () => (await nodes.count()) === before - office, "collapse folds a project");
  assert.match(await read("Office").getAttribute("aria-label"), new RegExp(`^Office, ${office} tasks`));
  assert.equal(await project("Office").locator(".project-count").innerText(), String(office));
  await snap("mind-folded");
  await page.getByRole("button", { name: "Expand Office", exact: true }).click();
  await until(async () => (await nodes.count()) === before, "expand brings its tasks back");

  await page.mouse.move(stage.x + stage.width / 2, stage.y + 20);
  await press("Fit");
  await page.waitForTimeout(400);
  const whole = await zoom();
  assert.ok(Math.abs(whole - fitted) < 15);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -50);
  await page.keyboard.up("Control");
  await until(async () => (await zoom()) > whole, "control and wheel zoom in");
  await page.mouse.wheel(0, 2000);
  await page.waitForTimeout(100);
  await project("School Courtyard").locator(".project-fold").focus();
  await page.keyboard.press("Tab");
  await page.waitForTimeout(400);
  const focused = await page.evaluate(() => document.activeElement.closest("[data-node]")?.getBoundingClientRect().toJSON());
  assert.ok(focused && focused.top >= stage.y && focused.bottom <= stage.y + stage.height);
  ok("Tab walks the tasks and brings them into view");
  await press("Fit");
  await until(async () => (await zoom()) === whole, "Fit shows the whole map again");

  await page.mouse.move(stage.x + 3, stage.y + stage.height / 2);
  await page.mouse.down();
  await page.mouse.move(stage.x + 1, stage.y + stage.height / 2);
  await page.mouse.move(stage.x - 60, stage.y + stage.height / 2);
  await page.mouse.up();
  const layerAt = () => page.locator(".mind-layer").evaluate((el) => getComputedStyle(el).transform);
  const rest = await layerAt();
  await page.mouse.move(stage.x + 200, stage.y + 40, { steps: 4 });
  assert.equal(await layerAt(), rest);
  ok("releasing outside the map ends the pan");

  const leaving = await node("f-l1").boundingBox();
  await page.mouse.move(leaving.x + leaving.width / 2, leaving.y + 6);
  await page.mouse.down();
  await page.mouse.move(leaving.x + 60, leaving.y + 60, { steps: 4 });
  await call("append_event", { line: JSON.stringify({ ts: new Date().toISOString(), card: "f-l1", action: "done", value: null, by: "agent" }) });
  await node("f-l1").waitFor({ state: "detached", timeout: 8000 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  assert.ok((await nodes.count()) > 0);
  ok("a card that closes elsewhere mid-drag leaves the map standing");

  assert.deepEqual(rig.errors, []);
  ok("no page errors");
}

async function legible(rig) {
  const { page } = rig;
  await openMap(rig);
  const { cards } = bigBoard();
  assert.equal(await page.locator("[data-node]").count(), cards.length);
  assert.equal(await page.locator("[data-project]").count(), 10);
  const fit = () => page.getByRole("button", { name: "Fit", exact: true }).click();
  const detail = () => page.locator(".mind").getAttribute("data-detail");
  for (const [width, height] of [[1440, 900], [1100, 700]]) {
    for (const colorScheme of ["dark", "light"]) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme });
      await fit();
      await page.waitForTimeout(450);
      assert.equal(await detail(), "full");
      assert.deepEqual([await clashes(page), await outside(page), await spills(page), await faintOrTiny(page, 11.9)], [[], [], [], []]);
      if (shots) await page.screenshot({ path: join(shots, `big-${width}-${colorScheme}.png`) });
      for (const name of [BIGGEST, ARABIC_PROJECT]) {
        await page.locator(`[data-project="${name}"] .project-read`).click();
        await page.waitForTimeout(450);
        assert.equal(await detail(), "full");
        assert.deepEqual([await spills(page), await faintOrTiny(page, 11)], [[], []]);
        if (shots) await page.screenshot({ path: join(shots, `big-${width}-${colorScheme}-${name === BIGGEST ? "project" : "arabic"}.png`) });
        await fit();
        await page.waitForTimeout(450);
      }
    }
    ok(`10 projects and ${cards.length} tasks fit, clear and apart at ${width}x${height}, dark and light`);
  }
  const fonts = await page.locator(".mind-title, .project-name").evaluateAll((all) => [...new Set(all.map((el) => getComputedStyle(el).fontFamily))]);
  assert.deepEqual(fonts, [await page.evaluate(() => getComputedStyle(document.body).fontFamily)]);
  assert.deepEqual(rig.errors, []);
  ok("the map uses the app's own font");
}

const rigs = [await startRig(), await startRig({ fill: fillBig })];
try {
  await Promise.all([everyday(rigs[0]), legible(rigs[1])]);
} finally {
  await Promise.all(rigs.map((rig) => rig.close()));
}
