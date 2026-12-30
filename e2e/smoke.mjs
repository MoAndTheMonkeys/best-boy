import { verifyJobs } from "./jobs.mjs";
import { verifyChat } from "./chat.mjs";
import { verifyMail } from "./mail.mjs";
import { verifyUpdates } from "./updates.mjs";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { startRig } from "./harness.mjs";

const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const rig = await startRig();
const { page, call } = rig;
page.setDefaultTimeout(8000);

let failures = 0;
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failures++;
};
const card = async (id) => (await call("desk_view")).cards.find((c) => c.id === id);
const calls = async (cmd) => (await page.evaluate(() => window.__calls)).filter((c) => c.cmd === cmd);
const row = (id) => page.locator(`[data-card="${id}"]`);
const menu = page.locator("[data-card-menu]");
const openCard = async (id) => {
  await row(id).locator(".tile-title").click();
  await menu.waitFor();
};
const closeCard = () => menu.getByRole("button", { name: "Close", exact: true }).click();
const snap = async (name) => shots && (await page.waitForTimeout(350), await page.screenshot({ path: join(shots, `${name}.png`) }));
const until = async (f, what, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await f()) return true;
    await page.waitForTimeout(100);
  }
  check(false, `${what} (timed out)`);
  return false;
};

try {
  await page.goto(rig.appUrl);
  await page.locator(".tile-title", { hasText: "Give six hens a new home" }).waitFor();
  check(true, "board loads from the real native side");

  const need = (label) => page.locator(".need", { hasText: label });
  check((await need("Due today").locator(".need-value").innerText()) !== "0", "Needs you counts what is due today");
  check((await page.getByText("Never sends").count()) === 0, "sending instructions stay at the point of action");
  await page.getByRole("button", { name: "Open month calendar" }).click();
  check((await page.locator(".week-heat").count()) >= 4, "each week has a workload rating");
  await snap("calendar");
  await page.getByRole("button", { name: "Back to week" }).click();
  await need("Decisions").click();
  check((await page.locator(".tile").count()) === 3 && (await row("f-q1").isVisible()), "a Needs-you number filters the board to its cards");
  await page.getByRole("button", { name: "Show every card" }).click();
  await snap("e2e-01-board");

  const todayCell = page.locator(".day.is-today");
  await todayCell.getByText("Order the tomato seedlings").click();
  await menu.waitFor();
  await closeCard();

  const look = () => page.evaluate(() => document.documentElement.dataset.theme);
  check((await look()) === "light", "before a choice the app wears the Mac's own look");
  await page.getByRole("group", { name: "Look" }).getByRole("button", { name: "Mid" }).click();
  await page.reload();
  await page.locator(".tile-title").first().waitFor();
  check((await look()) === "mid", "the chosen look survives a restart");

  await row("f-t1").locator(".tile-check label").first().click();
  await until(async () => (await card("f-t1"))?.done === true, "tick writes a done event");
  await until(async () => (await row("f-t1").count()) === 0, "a ticked card leaves the board (Done is hidden)");

  await row("f-q1").getByRole("button", { name: "Grapes" }).click();
  await until(async () => (await card("f-q1"))?.answer === "Grapes", "a tapped answer is written");

  await openCard("f-c1");
  await menu.getByRole("button", { name: /^Priority/ }).click();
  await page.getByRole("dialog", { name: "Priority" }).getByRole("button", { name: "Red flag" }).click();
  await until(async () => (await card("f-c1"))?.priority === "Red flag", "red flag persists in the native desk");
  const urgent = page.locator('[data-card="f-c1"][data-priority="Red flag"]');
  await urgent.waitFor();
  check(await urgent.evaluate((el) => getComputedStyle(el, "::after").animationName === "red-orbit"), "red outline animates");
  await page.emulateMedia({ reducedMotion: "reduce" });
  check(await urgent.evaluate((el) => getComputedStyle(el, "::after").animationName === "none"), "reduced motion stops the outline");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await menu.getByPlaceholder("Add a note").fill("Rang, he calls back at 3");
  await menu.getByPlaceholder("Add a note").press("Enter");
  await menu.getByText("Rang, he calls back at 3").waitFor();
  await closeCard();
  check(await until(() => row("f-c1").getByRole("img", { name: "1 comment" }).isVisible(), "the tile counts the comment"), "the tile counts the comment");

  const lane = (id) => page.locator(`[data-lane="${id}"]`);
  const drag = async (id, target) => {
    const from = await row(id).locator(".tile-title").boundingBox();
    const to = await target.boundingBox();
    await page.mouse.move(from.x + 12, from.y + 8);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + 160, { steps: 6 });
  };
  await drag("f-l1", lane("waiting"));
  check((await lane("waiting").getAttribute("data-drop")) === "over", "the lane under a dragged card shows it will take the drop");
  await page.mouse.up();
  await until(async () => (await card("f-l1"))?.lane === "waiting", "dragging a card to another lane moves it in the native desk");
  await lane("waiting").locator('[data-card="f-l1"]').waitFor();
  check((await menu.count()) === 0, "a drop does not open the card");
  await drag("f-l1", lane("now"));
  await page.keyboard.press("Escape");
  await page.mouse.up();
  check((await card("f-l1")).lane === "waiting" && (await menu.count()) === 0, "Esc cancels a drag");
  const short = await row("f-l1").locator(".tile-title").boundingBox();
  await page.mouse.move(short.x + 4, short.y + 6);
  await page.mouse.down();
  await page.mouse.move(short.x + 20, short.y + 8, { steps: 3 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await page.waitForTimeout(150);
  check((await menu.count()) === 0, "Esc on a short drag does not open the card");

  await page.getByRole("button", { name: /done$/ }).click();
  const doneLane = page.locator('.lane[aria-label="Done"]');
  await doneLane.scrollIntoViewIfNeeded();
  await drag("f-l1", doneLane);
  check((await doneLane.getAttribute("data-drop")) === null, "the Done lane never offers a drop");
  await page.mouse.up();
  await page.waitForTimeout(300);
  const refused = await card("f-l1");
  check(refused.lane === "waiting" && !refused.done, "dropping on Done changes nothing");
  await page.getByRole("button", { name: /done$/ }).click();

  await page.locator(".need", { hasText: "Decisions" }).click();
  const emptyLane = page.locator('.lane.is-empty[data-lane="later"]');
  await emptyLane.waitFor();
  await drag("f-q2", emptyLane);
  await page.mouse.up();
  await until(async () => (await card("f-q2"))?.lane === "later", "an empty lane strip accepts a drop");
  await page.getByRole("button", { name: "Show every card" }).click();

  await openCard("f-l1");
  await menu.getByRole("button", { name: /^Move to/ }).click();
  const laneChips = page.getByRole("dialog", { name: "Move to" });
  check(!(await laneChips.getByRole("button").allTextContents()).includes("Done"), "Move to leaves Done out");
  await laneChips.getByRole("button", { name: "Later today" }).click();
  await until(async () => (await card("f-l1"))?.lane === "later", "Move to puts the card in its new lane in the native desk");
  await closeCard();

  await openCard("f-w1");
  await menu.getByRole("button", { name: "Follow up" }).click();
  const composer = page.locator(".as-panel").getByLabel("Message your assistant");
  await until(async () => /The spare key from the caretaker.*f-w1/.test(await composer.inputValue()), "a follow-up request fills the composer with the task");
  await page.waitForTimeout(300);
  check((await calls("chat_send")).length === 0, "the follow-up request waits for the owner to send it");
  await composer.fill("");
  await page.getByRole("button", { name: "Close the assistant" }).click();
  await closeCard();

  await openCard("f-e1");
  await page.keyboard.press("Meta+k");
  await page.waitForTimeout(100);
  check(await page.evaluate(() => document.activeElement?.closest(".as-panel") !== null), "Cmd+K puts the cursor in the assistant");
  await page.keyboard.press("Escape");
  check((await page.locator(".as-panel").count()) === 0 && (await menu.isVisible()), "Esc closes the assistant before the card");
  await page.keyboard.press("Escape");
  check((await menu.count()) === 0, "a second Esc closes the card");

  await openCard("f-d1");
  const bubble = menu.locator(".chat-bubble");
  check(await bubble.isVisible(), "a message draft shows as a chat bubble");
  check(
    (await bubble
      .locator("p")
      .first()
      .evaluate((p) => getComputedStyle(p).direction)) === "rtl",
    "an Arabic line in the bubble runs right to left",
  );
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text) => { window.copied = text; } } }));
  await menu.getByRole("button", { name: "Copy", exact: true }).click();
  await menu.getByRole("button", { name: "Copied", exact: true }).waitFor();
  check((await page.evaluate(() => window.copied)).startsWith("أهلا سارة"), "Copy takes the message's exact words");
  check((await menu.getByRole("button", { name: "Open in your mail app" }).count()) === 0, "a chat message is copied, never handed to the mail app");
  await snap("e2e-02-message-draft");
  await closeCard();

  await openCard("f-d2");
  check(await menu.locator(".mail-preview").getByText("Marmalade on Saturday").isVisible(), "an email draft shows as a mail with its subject");
  await menu.getByRole("button", { name: "Open in your mail app" }).click();
  await until(async () => (await card("f-d2"))?.send.kind === "handed", "one click opens the email in the owner's own mail app");
  await menu.getByText("Check it and press Send yourself").waitFor();
  await menu.locator(".pill", { hasText: "you press Send there" }).waitFor();
  check(true, "the card says it is open, not sent");
  await closeCard();

  await page.getByRole("button", { name: "Open the assistant" }).click();
  const box = page.locator(".as-panel");
  await box.getByLabel("Message your assistant").fill("/");
  check(await box.locator(".menu").getByText("/next").isVisible(), "/ opens the command menu");
  await box.getByLabel("Message your assistant").fill("draft a message to Sara about v4");
  await box.getByLabel("Message your assistant").press("Enter");
  await box.locator(".msg.draft-msg .chat-bubble").waitFor({ timeout: 8000 });
  await until(
    async () => (await call("desk_view")).cards.some((c) => c.title.includes("Message Sara")),
    "the connector put the draft on the board",
  );
  await page.locator(".tile", { hasText: "Message Sara" }).waitFor();
  check(await page.locator(".tile", { hasText: "Message Sara" }).getByText("New").isVisible(), "the new card is marked New");
  await snap("e2e-03-assistant");
  const before = await box.boundingBox();
  const grip = await box.locator(".as-head h2").boundingBox();
  await page.mouse.move(grip.x + 10, grip.y + 8);
  await page.mouse.down();
  await page.mouse.move(grip.x + 10 - 200, grip.y + 8 + 40, { steps: 5 });
  await page.mouse.up();
  const after = await box.boundingBox();
  check(Math.abs(after.x - (before.x - 200)) < 40, "the assistant panel moves by its header");
  await page.getByRole("button", { name: "Close the assistant" }).click();

  check((await calls("open_email")).length === 1, "exactly one hand-off to the mail app");
  await verifyChat(page, call);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.locator(".post", { hasText: "Give six hens a new home" }).waitFor();
  check(await page.locator(".chart.ring").isVisible(), "the Done page draws the on-time ring");
  check(
    await page.locator(".post", { hasText: "What grows on the south wall?" }).getByText("Answered · Grapes").isVisible(),
    "an answered decision is in the thread",
  );
  await page.getByRole("button", { name: "Decisions", exact: true }).click();
  check((await page.locator(".post").count()) === 1, "decision tab filters completed work");
  await page.getByRole("button", { name: "All work", exact: true }).click();
  await snap("e2e-04-done");

  await page.getByRole("button", { name: "Sources" }).click();
  await page.getByRole("button", { name: "Check every source now", exact: true }).click();
  await page.locator('[data-source="desk"].s-ok').waitFor({ timeout: 30000 });
  check(true, "the Desk source is green");
  check((await page.locator('[data-source="mail"]').getAttribute("class")).includes("s-off"), "mail that is not connected shows as off, not green");
  await page.getByRole("button", { name: "Documents", exact: true }).click();
  await page.getByPlaceholder(/Find a file/).fill("Sara");
  await page.getByRole("button", { name: "Map", exact: true }).click();
  await page.locator(".connections").evaluate((el) => (el.scrollTop = 0));
  await snap("e2e-05-sources");
  await page.locator('button[data-source="desk"]').click();
  await page.locator('.source-row[data-source="desk"]').waitFor();
  await verifyMail(rig, check, snap);
  await page.getByRole("button", { name: "List", exact: true }).click();
  await page.locator('.source-row[data-source="desk"]').waitFor();

  await page.getByRole("button", { name: "Autonomous mode" }).click();
  const auto = page.getByRole("dialog", { name: "Autonomous mode" });
  await auto.getByText("Autonomous mode is off").waitFor();
  check(!(await call("overview")).autonomous, "viewing Autonomous does not enable sweeps");
  await auto.getByText("Something else").click();
  check(await auto.getByRole("button", { name: "Start", exact: true }).isDisabled(), "Autonomous asks for the task before it starts");
  await auto.getByLabel("Your task").fill("List every unpaid invoice");
  await auto.getByRole("button", { name: /^How long/ }).click();
  await page.getByRole("dialog", { name: "How long" }).getByRole("button", { name: "4 hours", exact: true }).click();
  await auto.getByRole("button", { name: /^How many runs/ }).click();
  await page.getByRole("dialog", { name: "How many runs" }).getByRole("button", { name: "2 runs", exact: true }).click();
  await auto.getByText(/2 times in all/).waitFor();
  await auto.getByRole("button", { name: "Start", exact: true }).click();
  await auto.getByText("Autonomous mode is on").waitFor();
  await auto.getByText("List every unpaid invoice").waitFor();
  const begun = await call("overview");
  check(begun.session.task === "List every unpaid invoice" && begun.session.runs === 2 && begun.sweepEvery === 120, "the helper gets the task, the runs and the gap between them");
  check(Math.abs(Date.parse(begun.autonomousUntil) - Date.now() - 4 * 3600000) < 60000, "the session ends after the chosen time");
  await auto.getByText("Background checks, schedules and reminders").click();
  await verifyJobs(auto, call);
  check(await auto.locator('[data-job="sweep"]').isVisible(), "the panel lists the sweep among the jobs in hand");
  check((await call("overview")).autonomous === true, "Autonomous is on in the native side");
  await snap("e2e-06-autonomous");
  await auto.getByRole("button", { name: "Stop", exact: true }).click();
  await until(async () => (await call("overview")).autonomous === false, "Autonomous turns off");
  await auto.getByRole("button", { name: "Close", exact: true }).click();
  await verifyUpdates(page, check, snap);
  await page.getByRole("button", { name: "Best Boy home" }).click();
  check(await until(() => page.locator(".tile").first().isVisible(), "the logo leads back to the board"), "the logo leads back to the board");

  check(rig.errors.length === 0, `no page errors ${rig.errors.join(" | ")}`);
} catch (e) {
  console.log(`FAIL ${e.message}`);
  failures++;
  await snap("e2e-failure");
} finally {
  await rig.close();
}
process.exit(failures ? 1 : 0);
