import "../team/test-environment.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import postgres from "postgres";
import { bootstrap, execute } from "../team/domain.ts";
import { freePort, startRig } from "./harness.mjs";

const shots = process.env.TEAM_CAPTURE;
if (shots) mkdirSync(shots, { recursive: true });
const maya = { id: randomUUID(), name: "Maya Noor", account: "maya@team.example" };
const nora = { id: randomUUID(), name: "Nora Haddad", account: "nora@team.example" };
const admin = postgres(process.env.TEST_ADMIN_URL);
const db = postgres(process.env.TEST_DATABASE_URL);
await bootstrap(admin, maya.id, maya.name);
const write = (who, name, args) => execute(db, who, name, { ...args, requestId: randomUUID() });
const { id: teamId } = await write(maya, "newTeam", { name: "Office", mine: true });
const { token } = await write(maya, "invite", { teamId, role: "member" });
await write(nora, "join", { token });
await write(maya, "answerJoin", { teamId, personId: nora.id, yes: true, role: "member" });
const noras = async () => (await execute(db, nora, "snapshot", { teamId })).cards;

const port = await freePort();
const origin = `http://127.0.0.1:${port}`;
const serverEnv = { ...process.env, PORT: String(port), PUBLIC_ORIGIN: origin };
delete serverEnv.TEST_ADMIN_URL;
const server = spawn(process.execPath, ["team/fixture.ts"], { env: serverEnv, stdio: "inherit" });
const signIn = async () => {
  const headers = { Origin: origin, "Content-Type": "application/json" };
  const signed = await fetch(`${origin}/api/fixture`, { method: "POST", headers, body: JSON.stringify(maya) });
  const Cookie = signed.headers.get("set-cookie").split(";")[0];
  const { csrf } = await (await fetch(`${origin}/api/me`, { headers: { Cookie } })).json();
  const post = async (path) => (await fetch(`${origin}/api/${path}`, { method: "POST", headers: { ...headers, Cookie, "X-CSRF": csrf }, body: "{}" })).json();
  return { code: async () => `${origin}/#pair=${(await post("device-code")).code}`, forget: () => post("forget-devices") };
};

const rig = await startRig({ env: { TEST_ADMIN_URL: "", TEST_DATABASE_URL: "" } });
const { page, call } = rig;
page.setDefaultTimeout(8000);
const shot = async (name) => shots && (await page.waitForTimeout(300), await page.screenshot({ path: `${shots}/${name}.png` }));
const button = (within, name) => within.getByRole("button", { name, exact: true });
const nav = (name) => page.getByRole("navigation", { name: "Pages" }).getByRole("button", { name, exact: true });
const menu = page.locator("[data-card-menu]");
const until = async (test, what) => {
  for (let i = 0; i < 80; i++) {
    if (await test()) return;
    await page.waitForTimeout(100);
  }
  assert.fail(what);
};
const look = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

try {
  await page.goto(rig.appUrl);
  await page.locator(".tile").first().waitFor();
  assert.equal(await nav("Shared").count(), 0, "nothing about teams shows on the desk until a team is connected");
  const { cards } = await call("desk_view");
  const card = cards.find((c) => c.type !== "draft" && !c.done && c.body && c.notes.length > 0) ?? cards.find((c) => !c.done && c.body);
  await page.locator(`.tile[data-card="${card.id}"] .tile-title`).click();
  await menu.waitFor();
  assert.equal(await menu.getByText("Share with someone").count(), 0);
  await page.keyboard.press("Escape");

  const web = await signIn();
  await nav("Sources").click();
  await page.getByRole("button", { name: "Team", exact: true }).click();
  const box = page.getByRole("region", { name: "Team" });
  await box.getByLabel("Connection code").fill("ABCD-EFGH");
  await button(box, "Connect").click();
  await box.getByRole("alert").getByText("Copy the whole code").waitFor();
  await box.getByLabel("Connection code").fill(await web.code());
  await button(box, "Connect").click();
  await box.getByText(`as ${maya.name}`).waitFor();
  await shot("20-app-connected");
  console.log("PASS the app connects with a one-time code, and shows nothing of teams before that");

  await nav("Board").click();
  await page.locator(`.tile[data-card="${card.id}"] .tile-title`).click();
  await button(menu, "Share with someone").click();
  const panel = page.locator(".share-panel");
  const view = panel.getByRole("region", { name: "Exactly what they see" });
  await view.getByText(card.title).first().waitFor();
  assert.equal(await view.getByText(card.body.slice(0, 40)).count(), 0, "the full text is off until it is chosen");
  assert.deepEqual(await noras(), [], "looking shares nothing");
  assert.ok(!/\dT\d\d:/.test(await panel.innerText()), "dates read as people write them");
  await shot("21-app-share");
  await button(panel, `Share with ${nora.name}`).click();
  await menu.getByText(`Shared with ${nora.name}`).waitFor();
  const [got] = await noras();
  assert.equal(got.title, card.title);
  assert.ok(!JSON.stringify(got).includes(card.body.slice(0, 40)));
  assert.deepEqual([got.origin, got.story, got.rights], [undefined, [], "work"]);
  assert.equal(await menu.getByText("Your card now differs").count(), 0);
  assert.equal((await noras()).length, 1);
  console.log("PASS one card reaches one person with only the chosen parts");

  await write(nora, "addNote", { teamId, cardId: got.id, text: "النسخة جاهزة. Ready by 5" });
  await write(nora, "editCard", { teamId, cardId: got.id, revision: got.revision, patch: { lane: "doing" } });
  await look();
  await menu.getByText("Ready by 5").waitFor();
  await menu.getByText(`${nora.name} started it`).waitFor();
  const before = (await call("desk_view")).cards.find((c) => c.id === card.id);
  assert.ok(!JSON.stringify(before).includes("Ready by 5"), "a team note never enters the private board");
  await menu.getByLabel("Add a note", { exact: true }).fill("PRIVATE thought");
  await button(menu, "Add").click();
  await until(async () => (await call("desk_view")).cards.find((c) => c.id === card.id).notes.some((n) => n.text === "PRIVATE thought"), "the private note is saved");
  await menu.getByLabel("Note for the team").fill("Thank you");
  await button(menu, "Add for the team").click();
  await until(async () => (await noras())[0].story.length === 2, "the team note arrives");
  assert.ok(!JSON.stringify(await noras()).includes("PRIVATE"));
  await shot("22-app-shared-card");
  console.log("PASS team notes come back, private notes stay on the desk");

  await page.keyboard.press("Escape");
  await nav("Shared").click();
  await button(page.getByRole("region", { name: "Look as a person" }), nora.name).click();
  await page.locator(".as-seen").getByText("Ready by 5").waitFor();
  await shot("23-app-shared-page");
  await button(page.locator(`[data-shared="${card.id}"]`), "Take back").click();
  await page.getByText("Nothing is shared").waitFor();
  assert.deepEqual(await noras(), []);
  console.log("PASS the Shared page shows what the person sees, and taking back removes it");

  await web.forget();
  await look();
  await nav("Sources").click();
  await page.getByRole("button", { name: "Team", exact: true }).click();
  await box.getByRole("alert").getByText("Connect this computer again").waitFor();
  await button(box, "Disconnect this computer").click();
  await box.getByLabel("Connection code").waitFor();
  assert.equal(await nav("Shared").count(), 0);
  assert.equal(await call("team_state"), null);
  assert.deepEqual(rig.errors, []);
  console.log("PASS a computer cut off on the web says so and can be disconnected");
} catch (error) {
  await shot("share-fail");
  console.error((await page.locator("body").innerText().catch(() => "")).slice(-900));
  throw error;
} finally {
  await rig.close();
  server.kill();
  await Promise.all([admin.end(), db.end()]);
}
