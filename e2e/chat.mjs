import assert from "node:assert/strict";

export async function verifyChat(page, call) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const area = page.getByLabel("Message your assistant");
  await button("Open the assistant").click();
  await page.evaluate(() => {
    window.__DEMO__ = { replies: [{ match: "", steps: [{ wait: 650, say: "Reply for the original tab" }] }] };
    window.dispatchEvent(new CustomEvent("desk-context", { detail: "Harbour Garden" }));
  });
  await button("New chat").click();
  await button("Catch me up").click();
  assert.match(await area.inputValue(), /Catch me up/);
  await area.press("Enter");
  await page.waitForFunction(() => window.__calls.some((c) => c.cmd === "chat_send" && c.args.prompt.includes("Harbour Garden")));
  await button("New chat").click();
  await area.fill("An unsent thought");
  const original = page.getByRole("tab", { name: /Catch me up/ });
  await page
    .locator(".chat-tab", { has: original })
    .getByRole("button", { name: /Close tab/ })
    .waitFor();
  assert.equal(await page.getByText("Reply for the original tab").count(), 0);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("desk-context", { detail: "School Courtyard" })));
  await original.click();
  assert.equal(await page.getByLabel("Request scope").inputValue(), "Harbour Garden");
  await page.getByText("Reply for the original tab").waitFor();
  await page.getByRole("tab", { name: "New chat", exact: true }).last().click();
  assert.equal(await area.inputValue(), "An unsent thought");
  await page.getByRole("button", { name: /Close tab Catch me up/ }).click();
  await button("History").click();
  await page.locator(".chat-history-list button", { hasText: "Catch me up" }).click();
  await page.getByText("Reply for the original tab").waitFor();
  await area.fill("Continue on this topic");
  await area.press("Enter");
  await button("Stop").click();
  await button("Stop").waitFor({ state: "hidden" });
  assert.equal(await page.evaluate(() => localStorage.getItem("engine.session." + localStorage.getItem("assistant.current"))), "sess-test");
  await button("AI settings").click();
  await button("Chat model").click();
  await button("Claude Sonnet").click();
  await page.getByLabel("Names and spellings").fill("Harbour Garden = Harbor Garden");
  await page.getByLabel("Your name").fill("Rosa");
  await page.getByLabel("How you write").fill("Short and warm");
  await button("Save").click();
  await button("Saved").waitFor();
  const overview = await call("overview");
  assert.equal(overview.chatModel, "sonnet");
  assert.deepEqual([overview.chatGlossary, overview.ownerName, overview.ownerVoice], ["Harbour Garden = Harbor Garden", "Rosa", "Short and warm"]);
  await button("AI settings").click();
  await area.fill("Gather dates");
  await button("Skills & workflows").click();
  await button("New skill").click();
  await page.getByLabel("Skill name").fill("Brief");
  assert.equal(await page.getByLabel("Step 1", { exact: true }).inputValue(), "Gather dates");
  await button("Add step").click();
  await page.getByLabel("Step 2", { exact: true }).fill("Verify dates");
  await page.getByLabel("Delegate step 2").check();
  await button("Add step").click();
  await page.getByLabel("Step 3", { exact: true }).fill("Prepare brief");
  await button("Save skill").click();
  await button("Back to chat").click();
  await button("Skills & workflows").click();
  await button("Edit").click();
  await page.getByLabel("Step 3", { exact: true }).fill("Write brief");
  await button("Save skill").click();
  await page.evaluate(() => {
    window.__DEMO__ = {
      replies: [
        { match: "gather dates", steps: [{ say: "Date found" }] },
        { match: "verify dates", steps: [{ wait: 1500, say: "Date confirmed" }] },
        { match: "write brief", steps: [{ say: "Brief ready" }] },
      ],
    };
  });
  const prompts = () => page.evaluate(() => window.__calls.filter((c) => c.cmd === "chat_send").map((c) => c.args));
  await button("Run 3 steps").click();
  await page.waitForFunction(() => window.__calls.some((c) => c.cmd === "chat_send" && c.args.prompt.startsWith("Verify dates")));
  assert.ok(await button("Model for this conversation").isDisabled());
  await button("Stop").click();
  await button("Retry from step 2").waitFor();
  const delegate = (await prompts()).at(-1);
  assert.match(delegate.prompt, /Date found/);
  assert.match(delegate.prompt, /Harbour Garden/);
  assert.equal(delegate.session, null);
  assert.equal(delegate.isolated, true);
  await button("Retry from step 2").click();
  await page.getByText("Brief · Completed 3 steps").waitFor();
  const calls = await prompts();
  assert.equal(calls.filter((c) => c.prompt.startsWith("Gather dates")).length, 1);
  assert.equal(calls.filter((c) => c.prompt.startsWith("Write brief")).length, 1);
  assert.match(calls.at(-1).prompt, /Date confirmed/);
  assert.equal(calls.at(-1).session, "sess-test");
  assert.equal(await area.inputValue(), "Gather dates");
  await button("Skills & workflows").click();
  await button("Edit").click();
  await page.getByLabel("Delegate step 1").check();
  await page.getByLabel("Run step 1 in parallel").check();
  await page.getByLabel("Run step 2 in parallel").check();
  await button("Save skill").click();
  const parallelReplies = async (wait) => page.evaluate((wait) => {
    window.__DEMO__ = { replies: [
      { match: "gather dates", steps: [{ wait: 5000, say: "First answer" }] },
      { match: "verify dates", steps: [{ wait, say: "Second answer" }] },
      { match: "write brief", steps: [{ say: "Final answer" }] },
    ] };
  }, wait);
  await parallelReplies(5000);
  await button("Run 3 steps").click();
  await page.waitForFunction((n) => window.__calls.filter((c) => c.cmd === "chat_send").length === n + 2, calls.length);
  const children = (await prompts()).slice(-2);
  assert.ok(children.every((child) => child.isolated && !child.session && !child.prompt.includes("Previous step")));
  await button("Stop").click();
  await button("Retry from step 1").waitFor();
  const cancelled = await page.evaluate(() => window.__calls.filter((c) => c.cmd === "chat_stop").map((c) => c.args.run));
  assert.ok(children.every((child) => cancelled.includes(child.run)));
  await parallelReplies(60);
  await button("Retry from step 1").click();
  await page.waitForFunction(() => window.__calls.some((c) => c.cmd === "workflow_save" && JSON.parse(c.args.value).outputs?.[1] === "Second answer"));
  const thread = children[0].thread;
  await page.waitForFunction(async (thread) => {
    const value = await window.__TAURI_INTERNALS__.invoke("call", { cmd: "workflow_load", args: { thread } });
    return value && JSON.parse(value).outputs[1] === "Second answer";
  }, thread);
  await page.reload();
  await button("Open the assistant").click();
  await button("Retry from step 1").waitFor();
  await page.getByText("1 of 3 steps saved").waitFor();
  assert.equal((await prompts()).length, 0);
  await page.getByLabel("Request scope").selectOption("");
  await page.evaluate(() => {
    window.__DEMO__ = { replies: [{ match: "gather dates", steps: [{ say: "First answer" }] }] };
  });
  await button("Retry from step 1").click();
  await page.getByText("Brief · Completed 3 steps").last().waitFor();
  await button("Stop").waitFor({ state: "hidden" });
  const resumed = await prompts();
  assert.equal(resumed.length, 2);
  assert.ok(resumed[0].prompt.startsWith("Gather dates"));
  assert.match(resumed[1].prompt, /Write brief[\s\S]+First answer.+Second answer/);
  assert.ok(resumed.every((child) => child.prompt.includes("Harbour Garden")));
  assert.equal(await call("workflow_load", { thread }), null);
  await call("workflow_save", {thread, value:JSON.stringify({status:"paused", outputs:[]})});
  await page.reload();
  await button("Open the assistant").click();
  await button("Clear saved progress").click();
  await button("Clear saved progress").waitFor({state:"hidden"});
  assert.equal(await call("workflow_load", {thread}),null);
  assert.equal(await button("Skills & workflows").isEnabled(),true);
  assert.equal((await prompts()).length,0);
  await button("Skills & workflows").click();
  await page.evaluate(() => {
    window.__DEMO__ = { replies: [
      { match: "gather dates", steps: [{ say: "Large answer" + " ".repeat(4 * 1024 * 1024) }] },
      { match: "verify dates", steps: [{ say: "Second answer" }] },
    ] };
  });
  await button("Run 3 steps").click();
  await page.getByText(/Halted at step 3/).last().waitFor();
  await button("Stop").waitFor({ state: "hidden" });
  assert.equal(await button("Retry from step 3").count(), 0, "oversize must not offer a retry");
  await button("Clear saved progress").waitFor();
  assert.equal((await prompts()).length, 2);
  assert.deepEqual(JSON.parse(await call("workflow_load", { thread })), { oversize: true });
  await page.reload();
  await button("Open the assistant").click();
  await button("Clear saved progress").click();
  await button("Clear saved progress").waitFor({state:"hidden"});
  assert.equal((await prompts()).length, 0);
  assert.equal(await call("workflow_load", {thread}),null);
  await button("Close the assistant").click();
  const tile = page.locator(".tile[data-card]").first();
  const task = await tile.getAttribute("data-card");
  await tile.locator(".tile-title").click();
  const ask = button("Ask");
  await ask.click();
  await area.fill("What is due for this task?");
  await button("Send").click();
  await button("Stop").waitFor({ state: "hidden" });
  assert.ok((await prompts()).at(-1).prompt.includes("Task ID " + task));
  await page.locator(".chat-tab:has([aria-selected=true]) button[aria-label^='Close tab']").click();
  await button("Close the assistant").click();
  await ask.click();
  await page.locator(".msg.me", { hasText: "What is due for this task?" }).waitFor();
  await button("Close the assistant").click();
  await page.locator("[data-card-menu]").getByRole("button", { name: "Close", exact: true }).click();
  await verifyPanel(page, button, area);
  await verifyStarter(page, button, prompts);
  await button("Open the assistant").click();
  await page.evaluate(() => {
    delete window.__DEMO__;
    window.dispatchEvent(new CustomEvent("desk-context", { detail: "" }));
  });
  await button("Close the assistant").click();
  console.log("ok   Scoped skills, workflow delegation, cancellation and retry, task history, concurrent tabs, model and glossary");
}

async function verifyPanel(page, button, area) {
  const orb = button("Open the assistant");
  const panel = page.locator(".as-panel");
  const drag = async (target, dx, dy) => {
    const box = await target.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 4 });
    await page.mouse.up();
  };
  const near = (a, b) => assert.ok(Math.abs(a - b) < 3, `${a} is not near ${b}`);
  const orbBefore = await orb.boundingBox();
  await drag(orb, -60, -40);
  assert.equal(await panel.count(), 0, "a drag must not open the assistant");
  near((await orb.boundingBox()).x, orbBefore.x - 60);
  await orb.click();
  await drag(panel.locator(".as-head h2"), -30, -20);
  const before = await panel.boundingBox();
  await drag(panel.locator(".as-resize"), -40, -50);
  const after = await panel.boundingBox();
  near(after.width, before.width - 40);
  near(after.height, before.height - 50);
  const placed = await panel.getAttribute("style");

  const held = Promise.withResolvers();
  await page.route("**/src/chat/Conversation.tsx*", async (route) => {
    await held.promise;
    await route.continue();
  });
  await page.reload();
  near((await orb.boundingBox()).x, orbBefore.x - 60);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("desk-ask", { detail: "Asked before the chat loaded" })));
  await panel.waitFor();
  assert.equal(await panel.getAttribute("style"), placed);
  assert.equal(await area.count(), 0);
  held.resolve();
  await area.waitFor();
  assert.equal(await area.inputValue(), "Asked before the chat loaded");
  await page.unroute("**/src/chat/Conversation.tsx*");

  await area.fill("/");
  await panel.locator(".menu").waitFor();
  await area.press("Escape");
  await panel.locator(".menu").waitFor({ state: "hidden" });
  assert.ok(await area.isVisible(), "Escape closes the command menu before the panel");

  await page.evaluate(() => {
    window.__DEMO__ = { replies: [{ match: "", steps: [{ wait: 700, say: "Answered while closed" }] }] };
  });
  await area.fill("Reply while closed");
  await area.press("Enter");
  await area.press("Escape");
  await page.locator('.orb[aria-busy="true"]').waitFor();
  await page.locator('.orb[aria-description="New reply"]').waitFor();
  await orb.click();
  await page.getByText("Answered while closed").waitFor();
  await button("Close the assistant").click();
  assert.equal(await page.locator('.orb[aria-description="New reply"]').count(), 0);
}

async function verifyStarter(page, button, prompts) {
  await button("Open the assistant").click();
  const sent = (await prompts()).length;
  const saved = () => page.evaluate(() => localStorage.getItem("assistant.workflows"));
  const library = await saved();
  await button("Skills & workflows").click();
  await button("Copy and edit Weekly report").click();
  assert.equal(await page.getByLabel("Skill name").inputValue(), "Weekly report");
  await button("Close the assistant").click();
  await button("Open the assistant").click();
  assert.equal(await page.getByLabel("Skill name").inputValue(), "Weekly report", "closing the panel keeps an unsaved edit");
  await button("Cancel").click();
  await button("Run Weekly report").click();
  await page.getByText("Weekly report · Completed 3 steps").waitFor();
  await button("Stop").waitFor({ state: "hidden" });
  const steps = (await prompts()).slice(sent);
  assert.deepEqual(steps.map((step) => step.isolated), [true, true, false]);
  assert.equal(await saved(), library, "running a starter saves nothing");
  await button("Close the assistant").click();
}
