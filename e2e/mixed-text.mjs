import assert from "node:assert/strict";
import { startRig } from "./harness.mjs";

const samples = [
  ["rtl", "تصل شاحنة GreenBox يوم الأحد الساعة 07:15 فجرًا."],
  ["ltr", "GreenBox says — الأصيص رقم ٤ مكسور."],
  ["rtl", "صور البذور من GreenBox https://example.com/seeds?tray=9&row=2 هنا."],
  ["rtl", "ثمن أكياس GreenBox هو 86.40 GBP (٦ أكياس)."],
  ["rtl", "🌱 1987 — عمر شجرة Oak-7 (north)"],
  ["ltr", "https://example.com/oak?ring=7#age — عمر الشجرة"],
  ["rtl", "١. اسق Tray 5"],
  ["rtl", "٢. اقرأ PDF بعد ٦:٤٥"],
];
const rig = await startRig({ viewport: { width: 1100, height: 820 } });
const { page } = rig;
try {
  const text = samples.map(([, line]) => line).join("\n");
  const open = () => page.locator('[data-card="f-d1"] .tile-title').click();
  await page.goto(rig.appUrl);
  await open();
  const menu = page.locator("[data-card-menu]");
  await menu.getByRole("button", { name: "Edit", exact: true }).click();
  await menu.locator(".draft-edit textarea").fill(text);
  await menu.getByRole("button", { name: "Save", exact: true }).click();
  await menu.locator(".chat-bubble p").nth(samples.length - 1).waitFor();
  await page.reload();
  await open();
  const bubble = menu.locator(".chat-bubble");
  await bubble.waitFor();
  const rows = await bubble.locator("p").evaluateAll(nodes => nodes.map(p => [getComputedStyle(p).direction, p.textContent]));
  assert.deepEqual(rows, samples);
  assert(await bubble.locator("p").evaluateAll(nodes => nodes.every(el => el.scrollWidth <= el.clientWidth + 1)));
  if (process.argv[2]) await bubble.screenshot({ path: process.argv[2] });
  console.log("Eight mixed-script lines preserved through edit, reload and preview");
} finally {
  await rig.close();
}
