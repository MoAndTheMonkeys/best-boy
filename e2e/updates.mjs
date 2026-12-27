export async function verifyUpdates(page, check, snap) {
  const footer = page.getByRole("group", { name: "App version" });
  const offer = (update) => page.evaluate((u) => (window.__UPDATE__ = u), update);
  const sidebar = page.getByRole("button", { name: "Update to 9.9.9" });
  const installs = async () => (await page.evaluate(() => window.__calls)).filter((c) => c.cmd === "update_install").length;

  await footer.getByText("Up to date").waitFor();
  await footer.getByRole("button", { name: "Source code" }).click();
  const opened = (await page.evaluate(() => window.__calls)).filter((c) => c.cmd === "open_source").map((c) => c.args.link);
  check(opened.at(-1) === "https://github.com/MoAndTheMonkeys/best-boy", "the app links to its source code");
  check((await sidebar.count()) === 0, "no update button while the app is current");

  await offer({ version: "9.9.9", refusal: "The assistant is still answering." });
  await footer.getByRole("button", { name: "Check for updates" }).click();
  await footer.getByText("9.9.9 is ready").waitFor();
  check((await installs()) === 0, "a new version waits for a click");
  await snap("e2e-08-update");

  await sidebar.click();
  await page.getByRole("alert").getByText("The update was not installed. The assistant is still answering.").waitFor();
  check(await sidebar.isEnabled(), "a refused update can be tried again");

  await offer({ version: "9.9.9" });
  await sidebar.click();
  await sidebar.getByText("Updating…").waitFor();
  check((await sidebar.isDisabled()) && (await page.getByRole("alert").count()) === 0, "an update in progress cannot start twice");
}
