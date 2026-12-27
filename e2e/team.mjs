import "../team/test-environment.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import postgres from "postgres";
import { bootstrap } from "../team/domain.ts";

const person = (name, account) => ({ id: randomUUID(), name, account: `${account}@team.example` });
const boss = person("Omar Saleh", "omar");
const huda = person("Huda Karim", "huda");
const lina = person("Lina Park", "lina");
const sami = person("سامي عادل", "sami");

const admin = postgres(process.env.TEST_ADMIN_URL);
await bootstrap(admin, boss.id, boss.name);
await admin.end();

const socket = createServer().listen(0, "127.0.0.1");
await once(socket, "listening");
const { port } = socket.address();
await new Promise((resolve) => socket.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const env = { ...process.env, PORT: String(port), PUBLIC_ORIGIN: origin };
delete env.TEST_ADMIN_URL;

const start = async () => {
  const child = spawn(process.execPath, ["team/fixture.ts"], { env, stdio: "inherit" });
  for (let i = 0; i < 100 && child.exitCode === null; i++) {
    const up = await fetch(`${origin}/healthz`).then((r) => r.ok, () => false);
    if (up) return child;
    await delay(100);
  }
  child.kill();
  throw new Error("The test server did not start");
};
let server = await start();
const stop = async () => {
  if (server.exitCode !== null || server.signalCode !== null) return;
  const exited = once(server, "exit");
  server.kill();
  await exited;
};

const evidence = process.env.TEAM_CAPTURE;
if (evidence) await mkdir(evidence, { recursive: true });
const shot = async (page, name) => {
  if (!evidence) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${evidence}/${name}.png`, animations: "disabled" });
};

const errors = [];
const browser = await chromium.launch();
const enter = async (who, viewport = { width: 1360, height: 860 }) => {
  const context = await browser.newContext({ viewport, locale: "en-US", colorScheme: "light" });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (error) => errors.push(error.message));
  if (who) {
    const signed = await page.request.post(`${origin}/api/fixture`, { headers: { Origin: origin }, data: who });
    assert.ok(signed.ok(), `sign-in ${signed.status()}`);
  }
  return page;
};
const command = async (page, name, args) => {
  const { csrf } = await (await page.request.get(`${origin}/api/me`)).json();
  const response = await page.request.post(`${origin}/api/command`, { headers: { Origin: origin, "X-CSRF": csrf }, data: { command: name, args } });
  return { status: response.status(), body: await response.json() };
};
const button = (page, name) => page.getByRole("button", { name, exact: true });
const go = (page, name) => page.getByRole("navigation", { name: "Pages" }).getByRole("button", { name, exact: true }).click();
const tile = (page, title) => page.locator(".tile", { hasText: title });
const menu = (page) => page.getByRole("dialog", { name: "Card details" });
const choose = async (page, label, choice) => {
  await menu(page).getByRole("button", { name: new RegExp(`^${label}`) }).click();
  await page.locator(".menu-row", { hasText: choice }).click();
};
const addCard = async (page, title, project) => {
  await button(page, "New task").click();
  const form = page.getByRole("dialog", { name: "New task" });
  await form.getByLabel("Title", { exact: true }).fill(title);
  await form.getByLabel("Project", { exact: true }).fill(project);
  await form.locator('button[type="submit"]').click();
  await tile(page, title).waitFor();
};
const joinBy = async (page, link, host) => {
  const who = await enter(page);
  await who.goto(link);
  await who.getByRole("heading", { name: "Waiting for the head to let you in" }).waitFor();
  assert.ok(!who.url().includes("join"), "the link's secret leaves the address bar");
  const asking = host.locator(`[data-asking="${page.id}"]`);
  await asking.getByText(page.account).waitFor();
  return { who, letIn: () => asking.getByRole("button", { name: "Let in" }).click() };
};

async function teamsAndPeople() {
  const landing = await enter();
  await landing.goto(origin);
  await landing.getByRole("link", { name: "Sign in" }).waitFor();
  assert.equal((await landing.request.get(`${origin}/api/me`)).status(), 401);
  await shot(landing, "01-sign-in");
  await landing.close();

  const top = await enter(boss);
  await top.goto(origin);
  await go(top, "All teams");
  assert.equal(await top.getByRole("alert").count(), 0);
  await top.getByLabel("New team name").fill("Marketing");
  await button(top, "Add team").click();
  const team = top.locator('[data-team="Marketing"]');
  await team.getByRole("button", { name: "Link for the head" }).click();
  const head = await joinBy(huda, await team.getByLabel("Head link for Marketing").inputValue(), top.locator('[data-team="Marketing"]'));
  await shot(top, "02-all-teams");
  await head.letIn();
  await top.getByText("Huda Karim · 1 person").waitFor();
  const page = head.who;
  await go(page, "People");
  await button(page, "Make a link").click();
  const link = await page.getByLabel("Join link", { exact: true }).inputValue();
  const member = await joinBy(lina, link, page);
  await shot(page, "03-asking");
  await member.letIn();
  await page.locator(`[data-person="${lina.id}"]`).waitFor();
  await page.getByRole("group", { name: "Join as" }).getByRole("button", { name: "Guest" }).click();
  await button(page, "Make a link").click();
  const guest = await joinBy(sami, await page.getByLabel("Join link", { exact: true }).inputValue(), page);
  await guest.letIn();
  await page.locator(`[data-person="${sami.id}"]`).waitFor();
  for (const { who } of [member, guest]) {
    await who.getByRole("heading", { name: "Board", exact: true }).waitFor();
  }
  assert.equal(await guest.who.getByRole("navigation", { name: "Pages" }).getByRole("button", { name: "People" }).count(), 0);
  console.log("PASS a link only asks to join; the admin lets in heads and the head lets in the team");
  return { top, head: page, member: member.who, guest: guest.who };
}

async function shareAndWork({ head, member, guest }) {
  await go(head, "Board");
  await addCard(head, "SECRET salary review", "Private matters");
  await addCard(head, "Check plan v3", "Harbour Garden");
  await tile(head, "Check plan v3").locator(".tile-title").click();
  await menu(head).getByText("Only you can see this card").waitFor();
  await choose(head, "Who does it", lina.name);
  await menu(head).getByText(`Will see it from now: ${lina.name}`).waitFor();
  assert.equal(await tile(member, "Check plan").count(), 0, "nothing is shared before Save");
  await shot(head, "04-who-sees-it");
  await menu(head).getByRole("button", { name: "Save", exact: true }).click();
  await menu(head).getByText(`Seen by You and ${lina.name}`).waitFor();
  await tile(member, "Check plan v3").waitFor();
  assert.ok(!(await member.content()).includes("SECRET"));
  assert.ok(!(await member.content()).includes("Private matters"));
  await tile(member, "Check plan v3").locator(".tile-title").click();
  assert.equal(await menu(member).getByRole("button", { name: /^Who/ }).count(), 0, "the person doing a card cannot pass it on");
  const note = "تم اعتماد النسخة ٣. Second layout, https://example.com/a?x=1 at 10:30";
  await menu(member).getByLabel("Add a note", { exact: true }).fill(note);
  await menu(member).getByRole("button", { name: "Add", exact: true }).click();
  await choose(member, "Move to", "In progress");
  await menu(head).getByText(note).waitFor();
  await menu(head).getByRole("button", { name: /^Move to: In progress/ }).waitFor();
  await shot(member, "05-member-card");
  await member.keyboard.press("Escape");
  await head.keyboard.press("Escape");
  await go(head, "People");
  await head.locator(`[data-person="${lina.id}"]`).getByRole("button", { name: "What they see from me" }).click();
  await head.getByRole("heading", { name: `What ${lina.name} sees from you` }).waitFor();
  assert.equal(await head.locator(".as-seen").count(), 1);
  await shot(head, "06-what-lina-sees");
  await guest.waitForTimeout(3200);
  assert.equal(await guest.locator(".tile").count(), 0);
  console.log("PASS a card reaches only the person named, work and notes come back, and the rest stays private");
}

async function takeAwayAndFail({ head, member, guest }) {
  await go(head, "Board");
  await tile(head, "Check plan v3").locator(".tile-title").click();
  await tile(member, "Check plan v3").locator(".tile-title").click();
  await choose(head, "Who does it", sami.name);
  await menu(head).getByText(`Will stop seeing it: ${lina.name}`).waitFor();
  await menu(head).getByRole("button", { name: "Save", exact: true }).click();
  await menu(member).waitFor({ state: "hidden" });
  await tile(member, "Check plan v3").waitFor({ state: "hidden" });
  await tile(guest, "Check plan v3").waitFor();
  await head.keyboard.press("Escape");

  const { teams } = (await command(guest, "me", {})).body;
  const { cards } = (await command(guest, "snapshot", { teamId: teams[0].id })).body;
  const again = { teamId: teams[0].id, cardId: cards[0].id, text: "Once only", requestId: randomUUID() };
  const first = await command(guest, "addNote", again);
  assert.equal(first.status, 200);
  await stop();
  await head.getByRole("alert").getByText("No connection").waitFor();
  assert.ok(await tile(head, "SECRET").count(), "the last board stays on screen without a connection");
  await shot(head, "07-no-connection");
  server = await start();
  await head.getByRole("alert").waitFor({ state: "hidden" });
  assert.deepEqual((await command(guest, "addNote", again)).body, first.body);
  const after = (await command(guest, "snapshot", { teamId: teams[0].id })).body;
  assert.equal(after.cards[0].story.filter((entry) => entry.text === "Once only").length, 1);
  console.log("PASS taking a card away closes it on the other screen; a restart loses nothing and a retry adds nothing");
}

async function computer({ head, top }) {
  await go(head, "People");
  await button(head, "Connect a computer").click();
  const line = await head.getByLabel("Connection code").inputValue();
  assert.ok(line.startsWith(`${origin}/#pair=`));
  const code = line.split("=")[1];
  const pair = () => fetch(`${origin}/api/device`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
  const { token } = await (await pair()).json();
  assert.equal((await pair()).status, 403, "a code works once");
  const asComputer = (name) => fetch(`${origin}/api/command`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ command: name, args: {} }) });
  assert.equal((await asComputer("me")).status, 200);
  await button(head, "Disconnect my computers").click();
  await head.getByText("No computer is connected to your account now.").waitFor();
  assert.equal((await asComputer("me")).status, 401);

  await top.route("**/api/command", (route) => (route.request().postDataJSON().command === "newTeam" ? route.fulfill({ status: 401, json: { error: "Sign in again to continue" } }) : route.continue()));
  await top.getByLabel("New team name").fill("Sales");
  await button(top, "Add team").click();
  await top.getByText("Sign in once more to confirm it is you").waitFor();
  assert.equal(await top.getByRole("link", { name: "Sign in" }).getAttribute("href"), "/api/login?again=1");
  await top.unroute("**/api/command");
  console.log("PASS a computer connects with a one-time code and is cut off on request");
}

async function looksAndPhone({ head }) {
  for (const look of ["light", "mid", "dark"]) {
    await head.evaluate((value) => localStorage.setItem("theme", value), look);
    await head.reload();
    await tile(head, "Check plan v3").waitFor();
    await shot(head, `08-board-${look}`);
    await go(head, "People");
    await head.locator(`[data-person="${lina.id}"]`).waitFor();
    await shot(head, `09-people-${look}`);
  }
  for (const name of ["Mind", "Slate"]) {
    await go(head, name);
    await head.locator(".mind-title, .slate-project", { hasText: /Check plan|Harbour Garden/ }).waitFor();
    await shot(head, `10-${name.toLowerCase()}`);
  }
  await head.setViewportSize({ width: 390, height: 844 });
  for (const name of ["Board", "People"]) {
    await go(head, name);
    assert.ok(await head.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} fits a phone`);
    const cut = await head.locator(".head-tools button, .team-row button, .team-row select").evaluateAll((all) => all.filter((el) => el.getBoundingClientRect().right > innerWidth).map((el) => el.ariaLabel ?? el.textContent));
    assert.deepEqual(cut, [], `every button on ${name} is reachable on a phone`);
    await shot(head, `11-phone-${name.toLowerCase()}`);
  }
  await head.setViewportSize({ width: 1360, height: 860 });
  console.log("PASS board, mind map, slate and people in three looks and at phone width");
}

async function removed({ head, member, top }) {
  await go(head, "People");
  const row = head.locator(`[data-person="${lina.id}"]`);
  await row.getByRole("button", { name: "Remove", exact: true }).click();
  await shot(head, "12-remove");
  await row.getByRole("button", { name: `Remove ${lina.name}` }).click();
  await member.getByRole("heading", { name: "Ask your team for a link" }).waitFor();
  assert.equal(await member.locator(".tile").count(), 0);
  const { teams } = (await command(head, "me", {})).body;
  assert.equal((await command(member, "snapshot", { teamId: teams[0].id })).status, 403);
  assert.equal((await command(top, "snapshot", { teamId: teams[0].id })).status, 403, "the admin reads no team's cards");
  const source = head.getByRole("link", { name: "Source code" });
  assert.equal(await source.getAttribute("href"), "https://github.com/MoAndTheMonkeys/best-boy");
  await head.route("**/api/logout", (route) => route.abort());
  await button(head, "Sign out").click();
  await head.getByRole("heading", { name: "You may still be signed in" }).waitFor();
  assert.equal(await head.getByText("You are signed out.").count(), 0, "a failed sign-out never says it worked");
  await head.unroute("**/api/logout");
  await button(head, "Try signing out again").click();
  await head.getByText("You are signed out.").waitFor();
  await source.waitFor();
  assert.equal((await head.request.get(`${origin}/api/me`)).status(), 401);
  console.log("PASS removal clears the person's open screen and the admin never sees a team's cards");
}

try {
  const people = await teamsAndPeople();
  await shareAndWork(people);
  await takeAwayAndFail(people);
  await computer(people);
  await looksAndPhone(people);
  await removed(people);
  assert.deepEqual(errors, []);
} catch (error) {
  for (const context of browser.contexts()) {
    for (const page of context.pages()) {
      await shot(page, `fail-${randomUUID().slice(0, 4)}`);
      console.error("---", (await page.locator("body").innerText().catch(() => "")).slice(0, 700));
    }
  }
  throw error;
} finally {
  await browser.close();
  await stop();
}
