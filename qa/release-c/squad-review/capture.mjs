// Fixture UI check: node qa/release-c/squad-review/capture.mjs [url] (fixture server running).
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
const url = process.argv[2] ?? "http://127.0.0.1:5202/";
const dir = new URL("./evidence/", import.meta.url).pathname;
const browser = await chromium.launch({ channel: "chrome" });
const metrics = [];
for (const width of [1440, 1024, 768, 390, 360, 320]) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url, { waitUntil: "networkidle" });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const offscreen = await page
    .locator("button[aria-label*='Fixture Squad']")
    .evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().right > innerWidth).length);
  const row = { width, offscreenActions: offscreen, overflow: await overflow(), dialogs: {} };
  await page.screenshot({ path: `${dir}final-list-${width}.png`, fullPage: true });
  for (const [name, label] of [
    ["approval", "Approve"],
    ["reject", "Reject"],
  ]) {
    await page.getByRole("button", { name: `${label} Fixture Squad 1` }).click();
    const box = await page.getByRole("dialog").boundingBox();
    row.dialogs[name] = { left: box.x, right: box.x + box.width, overflow: await overflow() };
    await page.screenshot({ path: `${dir}final-${name}-${width}.png` });
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });
  }
  row.errors = errors;
  metrics.push(row);
  await page.close();
}
await browser.close();
writeFileSync(`${dir}final-metrics.json`, JSON.stringify(metrics, null, 2) + "\n");
console.log(JSON.stringify(metrics));
