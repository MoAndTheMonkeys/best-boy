import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { root, startRig } from "./harness.mjs";

const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const mail = { inbox: [{ id: "window@example.com", from: "Hugo <hugo@example.com>", to: "rosa@example.com", subject: "From next door", text: "Her window is on the shed side, and she sleeps with it open." }] };
const rig = await startRig({ mail });
const { page, call } = rig;
page.setDefaultTimeout(8000);

const sql = (statement) => execFileSync("/usr/bin/sqlite3", ["-cmd", ".timeout 5000", join(rig.env.BEST_BOY_DATA_DIR, "state.db"), statement]);
const ok = (what) => console.log(`ok   ${what}`);
const menu = page.locator("[data-card-menu]");
const tile = (id) => page.locator(`.tile[data-card="${id}"]`);
const title = (id) => tile(id).locator(".tile-title");
const row = (name) => menu.getByRole("button", { name });
const card = async (id) => (await call("desk_view")).cards.find((c) => c.id === id);
const openId = () => menu.getAttribute("data-card-menu");
const viewport = () => page.viewportSize();
const activeText = () => page.evaluate(() => document.activeElement?.textContent?.trim());
const event = (id, action, value, by, ts = new Date().toISOString()) => call("append_event", { line: JSON.stringify({ ts, card: id, action, value, by }) });
const until = async (test, what) => {
  for (let i = 0; i < 80; i++) {
    if (await test()) return;
    await page.waitForTimeout(100);
  }
  assert.fail(what);
};
const look = async (name) => {
  if (!shots) return;
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(shots, `${name}-${viewport().width}-${colorScheme}.png`) });
  }
  await page.emulateMedia({ colorScheme: "light" });
};
const inside = async (panel = menu) => {
  const { width, height } = viewport();
  let box;
  await until(async () => {
    box = await panel.boundingBox();
    return box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height;
  }, "the panel is in the window");
  return box;
};
const press = async (id) => {
  const box = await tile(id).boundingBox();
  const at = { x: box.x + box.width / 2, y: box.y + Math.min(20, box.height / 2) };
  await page.mouse.click(at.x, at.y);
  await until(async () => (await menu.count()) === 1 && (await openId()) === id, `${id} opens`);
  await page.waitForTimeout(180);
  return at;
};
const nextTo = async (at) => {
  const box = await inside();
  const gap = Math.min(Math.abs(box.x - at.x), Math.abs(box.x + box.width - at.x));
  assert.ok(gap <= 14, `beside the click, ${gap} px away`);
  assert.ok(at.y >= box.y && at.y <= box.y + box.height, "level with the click");
};
const closed = () => menu.waitFor({ state: "detached" });

async function places() {
  for (const size of [{ width: 1440, height: 900 }, { width: 1100, height: 700 }]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(200);
    const seen = await page.locator(".lanes .tile[data-card]").evaluateAll((tiles) =>
      tiles.map((t) => ({ id: t.dataset.card, box: t.getBoundingClientRect().toJSON() })).filter(({ box }) => box.right <= innerWidth && box.top + 30 < innerHeight && box.left >= 0),
    );
    const by = (score) => seen.toSorted((a, b) => score(b.box) - score(a.box))[0].id;
    const spots = { left: by((b) => -b.left), right: by((b) => b.right), bottom: by((b) => b.top) };
    for (const [edge, id] of Object.entries(spots)) {
      await nextTo(await press(id));
      if (edge === "right") await look("menu-right-edge");
      await page.keyboard.press("Escape");
      await closed();
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(200);
  await nextTo(await press("f-q1"));
  await look("menu-middle");
  await page.keyboard.press("Escape");
  await closed();
  ok("the menu opens beside the click, inside the window, at every edge and size");
}

async function switching() {
  await press("f-t1");
  assert.equal(await page.locator("main.page").evaluate((el) => el.inert), false);
  const at = await press("f-w1");
  assert.equal(await menu.count(), 1);
  await nextTo(at);
  await page.keyboard.press("Escape");
  await closed();
  assert.equal(await activeText(), "The spare key from the caretaker");

  await title("f-x5").focus();
  await page.keyboard.press("Enter");
  await menu.waitFor();
  await inside();
  assert.ok(await menu.evaluate((el) => el === document.activeElement), "focus moves in");
  await page.keyboard.press("ArrowDown");
  assert.equal(await activeText(), "Done");
  await page.keyboard.press("ArrowDown");
  assert.equal(await activeText(), "Ask");
  await page.keyboard.press("ArrowUp");
  assert.equal(await activeText(), "Done");
  await page.keyboard.press("Escape");
  await closed();
  assert.equal(await activeText(), "New path lights planned for the harbour");

  await press("f-x5");
  await page.locator(".head-row h1").click();
  await closed();
  assert.equal(await activeText(), "New path lights planned for the harbour");
  ok("a second card takes one click; Esc and a click outside close it and focus returns");
}

async function choosing() {
  await press("f-x5");
  const list = page.getByRole("dialog", { name: "Priority" });
  await row(/^Priority/).click();
  await inside(list);
  const [from, box] = [await row(/^Priority/).boundingBox(), await list.boundingBox()];
  assert.ok(Math.abs(box.y - from.y - from.height) < 8 || Math.abs(from.y - box.y - box.height) < 8, "the choices open at their button");
  await page.keyboard.press("Escape");
  await list.waitFor({ state: "detached" });
  assert.equal(await menu.count(), 1);
  await row(/^Move to/).click();
  await row(/^Priority/).click();
  assert.equal(await page.getByRole("dialog", { name: "Move to" }).count(), 0);
  await page.keyboard.press("ArrowDown");
  assert.ok(await list.evaluate((el) => el.contains(document.activeElement)), "arrows stay in the open dropdown");
  await list.getByRole("button", { name: "Medium" }).click();
  await until(async () => (await card("f-x5")).priority === "Medium", "the priority is saved");
  await row("Priority: Medium").waitFor();
  assert.ok((await activeText()).includes("Medium"), "focus returns to the dropdown");
  await row(/^Priority/).click();
  await list.getByRole("button", { name: "Normal" }).click();
  await row("Priority: Normal").waitFor();
  const height = (await menu.boundingBox()).height;
  assert.ok(height < 420, `a plain card's menu is small, ${height} px`);
  await page.keyboard.press("Escape");
  await closed();
  ok("lane, priority and park are dropdowns: two presses each, one open at a time");
}

async function dragging() {
  await press("f-x5");
  const before = await menu.boundingBox();
  const grip = await menu.locator("h2").boundingBox();
  await page.mouse.move(grip.x + 30, grip.y + 8);
  await page.mouse.down();
  await page.mouse.move(grip.x + 130, grip.y - 52, { steps: 5 });
  await page.mouse.up();
  const after = await menu.boundingBox();
  assert.ok(Math.abs(after.x - before.x - 100) < 3 && Math.abs(after.y - before.y + 60) < 3, "the header drags it");
  await page.setViewportSize({ width: 800, height: 500 });
  await page.waitForTimeout(150);
  await inside();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.keyboard.press("Escape");
  await closed();
  ok("the header drags the menu and a smaller window keeps it in view");
}

async function story() {
  await press("f-x2");
  const head = row(/^Story · 5/);
  const entries = menu.locator("[data-entry]");
  assert.equal(await head.getAttribute("aria-expanded"), "false");
  assert.equal(await entries.count(), 1);
  assert.equal(await entries.first().getAttribute("data-entry"), "m5");
  await look("story-collapsed");
  await row("Show all 5").click();
  assert.equal(await head.getAttribute("aria-expanded"), "true");
  assert.deepEqual(await entries.evaluateAll((all) => all.map((e) => e.dataset.entry)), ["m1", "m2", "m3", "m4", "m5"]);
  await menu.getByText("Passing on what The neighbour said, not heard from The neighbour").waitFor();
  assert.equal(await menu.locator('li li li [data-entry="m3"]').count(), 1);
  await menu.locator('[data-entry="m2"]').getByText("Petra (electrician) to you, email").waitFor();
  assert.equal(await menu.locator('[data-entry="m3"] .entry-text').evaluate((p) => getComputedStyle(p).direction), "rtl");
  await inside();
  await until(() => entries.first().evaluate((el) => el.getBoundingClientRect().top >= el.closest(".pop-body").getBoundingClientRect().top), "the story starts at its first entry");
  await look("story-expanded");
  await menu.locator('[data-entry="m4"]').getByRole("button", { name: "Open the email in your mail app" }).click();
  await menu.getByText("(demo) Opened the message").waitFor();

  await menu.locator('[data-entry="m2"]').getByRole("button", { name: "Reply" }).click();
  await menu.getByText(/^Replying to Petra/).waitFor();
  const box = menu.getByPlaceholder("Add a note");
  assert.ok(await box.evaluate((el) => el === document.activeElement));
  await page.keyboard.type("How loud is it");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("by the shed?");
  await page.keyboard.press("Enter");
  await until(async () => (await card("f-x2")).notes.length === 6, "the reply is saved");
  const mine = (await card("f-x2")).notes.find((n) => n.by === "me");
  assert.deepEqual([mine.re, mine.text], ["m2", "How loud is it\nby the shed?"]);
  const told = menu.locator(`[data-entry="${mine.id}"]`);
  await told.getByText("You", { exact: true }).waitFor();
  assert.equal(await box.inputValue(), "");
  assert.equal(await menu.locator(`li:has(> [data-entry="m2"]) > ol [data-entry="${mine.id}"]`).count(), 1);
  await look("story-replied");

  await told.getByRole("button", { name: "Edit" }).click();
  await told.getByLabel("Edit your note").fill("How loud is it by the shed?");
  await page.keyboard.press("Enter");
  await until(async () => (await card("f-x2")).notes.some((n) => n.text === "How loud is it by the shed?"), "the edit is saved");
  await told.getByRole("button", { name: "Edit" }).click();
  await page.keyboard.press("Escape");
  assert.equal(await menu.count(), 1);
  await told.getByRole("button", { name: "Delete" }).click();
  await told.getByRole("button", { name: "Keep it" }).click();
  await told.getByRole("button", { name: "Delete" }).click();
  await told.getByRole("button", { name: "Delete note" }).click();
  await told.waitFor({ state: "detached" });
  assert.equal((await card("f-x2")).notes.length, 5);
  assert.equal(await menu.locator('[data-entry="m1"]').getByRole("button", { name: "Delete" }).count(), 0);

  await box.fill("Half a thought");
  await page.keyboard.press("Escape");
  await closed();
  await press("f-x2");
  assert.equal(await head.getAttribute("aria-expanded"), "true");
  assert.equal(await box.inputValue(), "Half a thought");
  await box.fill("");
  await head.click();
  assert.equal(await entries.count(), 1);
  await row(/^Open (email|file)$/).click();
  await menu.getByText("(demo) Opened the file").waitFor();
  await page.keyboard.press("Escape");
  await closed();
  ok("the story collapses, expands, replies, edits, deletes and names relayed words");
}

async function notesToDo() {
  const todo = page.getByRole("button", { name: /to deal with$/ });
  assert.equal(await todo.count(), 0);
  await press("f-c1");
  await menu.getByPlaceholder("Add a note").fill("Ask him about Tuesday");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await todo.click();
  const composer = page.getByLabel("Message your assistant");
  await until(async () => /Call the rope maker \(Task ID f-c1\)/.test(await composer.inputValue()), "the prompt lists the card");
  await composer.fill("");
  await page.getByRole("button", { name: "Close the assistant" }).click();
  await event("f-c1", "note", { text: "Asked. He is free on Tuesday." }, "sweep", new Date(Date.now() + 1000).toISOString());
  await todo.waitFor({ state: "detached" });
  ok("notes to deal with counts your unanswered notes and hands them to the assistant");
}

async function pictures() {
  const path = await call("attach_image", { bytes: [...readFileSync(join(root, "fixtures/images/picture-b.png"))], ext: "png" });
  await event("f-x6", "note", { text: "The sign", images: [path] }, "me");
  await press("f-x6");
  await row("Open image 1").click();
  const image = page.getByRole("dialog", { name: "Image" });
  await image.waitFor();
  await page.keyboard.press("Escape");
  await image.waitFor({ state: "detached" });
  await row("Open image 1").click();
  await image.click();
  await image.waitFor({ state: "detached" });
  assert.equal(await menu.count(), 1);
  await row("Delete").click();
  await row("Delete note").click();
  await until(async () => (await card("f-x6")).notes.length === 0, "the note is gone");
  await page.keyboard.press("Escape");
  await closed();
  ok("a picture opens over the menu and closes back to it");
}

async function draft() {
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text) => { window.copied = text; } } }));
  await press("f-d1");
  await row("Copy").click();
  await row("Copied").waitFor();
  assert.equal(await page.evaluate(() => window.copied), (await card("f-d1")).draft.text);
  await look("draft");
  await page.keyboard.press("Escape");
  ok("Copy draft copies the exact words");
}

async function freshness() {
  const line = page.getByRole("group", { name: "Mail" });
  await line.getByText(/^Mail \d\d:\d\d$/).waitFor({ timeout: 20000 });
  const jobs = (change) => sql(`update jobs set ${change} where id = 'sweep'`);
  await line.getByRole("button", { name: "Check now" }).click();
  await line.getByRole("button", { name: "Checking…" }).waitFor();
  await look("checking");
  jobs("state = 'idle', enabled = 0, next_run = null, last_result = 'Read 3 new messages, added 1 card'");
  await line.getByText("Read 3 new messages, added 1 card").waitFor();
  await line.getByRole("button", { name: "Check now" }).waitFor();
  ok("the header says how fresh the mail is and checks once on request");
}

async function panels() {
  for (const size of [{ width: 1440, height: 900 }, { width: 1100, height: 700 }]) {
    await page.setViewportSize(size);
    await look("board");
    const auto = page.getByRole("dialog", { name: "Autonomous mode" });
    const trigger = page.getByRole("button", { name: "Autonomous mode" });
    await trigger.click();
    await auto.waitFor();
    await page.waitForTimeout(180);
    const from = await trigger.boundingBox();
    const box = await inside(auto);
    assert.ok(box.x - (from.x + from.width) < 14, "beside its button");
    await look("autonomous");
    await trigger.click();
    await auto.waitFor({ state: "detached" });
    const sheet = page.getByRole("dialog", { name: "To-do list" });
    await page.getByRole("button", { name: "To-do list", exact: true }).click();
    await sheet.waitFor();
    await page.waitForTimeout(180);
    await inside(sheet);
    await look("todo");
    await sheet.getByRole("button", { name: "The spare key from the caretaker" }).click();
    await menu.waitFor();
    await page.keyboard.press("Escape");
    await closed();
    assert.equal(await sheet.count(), 1);
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Run the day" }).click();
    await look("run-choice");
    await page.keyboard.press("Escape");
    if (size.width === 1100 && shots) {
      await press("f-x2");
      await look("menu-middle");
      await row("Show all 5").click();
      await look("story-expanded");
      await page.keyboard.press("Escape");
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  ok("Autonomous and the to-do list float at their buttons");
}

async function parking() {
  const need = (label) => page.locator(".need", { hasText: label }).locator(".need-value").innerText();
  const today = Number(await need("Due today"));
  await press("f-x0");
  const choice = page.getByRole("dialog", { name: "Park until" });
  await row(/^Park until/).click();
  await look("park-open");
  await choice.getByRole("button", { name: "Tomorrow 09:00" }).click();
  await until(async () => (await card("f-x0")).parkedUntil, "the park is saved");
  const morning = new Date();
  morning.setDate(morning.getDate() + 1);
  morning.setHours(9, 0, 0, 0);
  assert.equal((await card("f-x0")).parkedUntil, morning.toISOString());
  const day = morning.toLocaleDateString("en-GB", { weekday: "short" });
  await page.locator('[data-lane="later"] [data-card="f-x0"]').getByText(`Back ${day} 09:00`).waitFor();
  assert.equal(Number(await need("Due today")), today - 1);
  await look("parked");
  await row(/^Park until: Back/).click();
  await choice.getByRole("button", { name: "Bring back now" }).click();
  await page.locator('[data-lane="now"] [data-card="f-x0"]').waitFor();
  assert.equal(Number(await need("Due today")), today);

  await row(/^Park until/).click();
  await choice.getByRole("button", { name: "Tomorrow 09:00" }).click();
  await page.keyboard.press("Escape");
  await page.locator('[data-lane="later"] [data-card="f-x0"]').waitFor();
  await page.clock.setFixedTime(new Date(morning.getTime() + 60000));
  await page.locator('[data-lane="now"] [data-card="f-x0"]').waitFor({ timeout: 12000 });
  ok("a parked card waits in Later, leaves the counts and returns by itself");
}

try {
  await call("mail_read_now");
  await call("check_now");
  sql("update sources set state = 'ok' where id = 'engine'");
  await page.goto(rig.appUrl);
  await title("f-t1").waitFor();
  await places();
  await switching();
  await choosing();
  await dragging();
  await story();
  await pictures();
  await draft();
  await notesToDo();
  await freshness();
  await panels();
  await parking();
  assert.deepEqual(rig.errors, []);
} catch (failure) {
  if (shots) await page.screenshot({ path: join(shots, "failure.png") });
  throw failure;
} finally {
  await rig.close();
}
