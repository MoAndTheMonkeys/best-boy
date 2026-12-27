import assert from "node:assert/strict";

export async function verifyJobs(auto, call) {
  const session = await call("overview");
  assert.ok(Date.parse(session.autonomousUntil) > Date.now());
  await auto.getByRole("button", {name:"New schedule"}).click();
  await auto.getByLabel("Schedule title").fill("Recurring verification");
  await auto.getByLabel("Schedule instructions").fill("Check the desk");
  await auto.getByRole("button", {name:"Create schedule"}).click();
  const schedule = auto.locator("[data-job]").filter({hasText:"Recurring verification"});
  await schedule.getByRole("button",{name:"Pause"}).click();
  await schedule.getByRole("button",{name:"Resume"}).click();
  await schedule.getByRole("button",{name:"Pause"}).waitFor();
  await schedule.getByRole("button",{name:"Delete"}).click();
  await schedule.getByRole("button",{name:"Confirm delete"}).click();
  await schedule.waitFor({state:"detached"});
  assert.ok(!(await call("overview")).jobs.some(job => job.title === "Recurring verification"));
  const index = auto.locator('[data-job="index"]');
  await index.getByRole("button", { name: "Pause" }).click();
  await index.getByRole("button", { name: "Resume" }).waitFor();
  assert.equal((await call("overview")).jobs.find((job) => job.id === "index").enabled, false);
  await index.getByRole("button", { name: "Resume" }).click();
  await index.getByRole("button", { name: "Pause" }).waitFor();
  await auto.getByLabel("When", { exact: true }).fill("2099-01-11T13:30");
  await auto.getByLabel("Reminder text").fill("Job verification");
  await auto.getByRole("button", { name: "Remind me" }).click();
  const reminder = auto.locator("[data-job]").filter({ hasText: "Job verification" });
  await reminder.getByRole("button", { name: "Delete" }).click();
  await reminder.getByRole("button", { name: "Confirm delete" }).click();
  await reminder.waitFor({ state: "detached" });
  assert.ok(!(await call("overview")).jobs.some((job) => job.title.includes("Job verification")));
}
