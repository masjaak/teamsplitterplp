// Fixture capture for one Admin harness route (qa/member-redesign; HARNESS_PORT, default 5199).
// Usage: node qa/release-c/shoot-admin.mjs <harness-path> <out-dir> [state] [prefix]
// Records actual CSS width, horizontal overflow, page errors and the scoped V01.1 palette.
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const [path, outDir, state = "verified", prefix = "after"] = process.argv.slice(2);
const widths = [1440, 1024, 768, 390, 360, 320];
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
const metrics = [];
for (const width of widths) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`http://localhost:${process.env.HARNESS_PORT ?? 5199}/?state=${state}&path=${encodeURIComponent(path)}`, { timeout: 120_000 });
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  const result = await page.evaluate(() => {
    const scope = document.querySelector(".plp-admin");
    const css = scope ? getComputedStyle(scope) : null;
    const token = (name) => css?.getPropertyValue(name).trim() ?? null;
    return {
      cssWidth: innerWidth,
      overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      colors: ["--surface-frame", "--surface", "--ink", "--ink-secondary", "--line"].map(token),
    };
  });
  await page.screenshot({ path: `${outDir}/${prefix}-${width}.png`, fullPage: true });
  metrics.push({ width, state, ...result, errors });
  console.log(JSON.stringify({ width, overflow: result.overflow, errors: errors.length }));
  await page.close();
}
await browser.close();
writeFileSync(`${outDir}/${prefix}-metrics.json`, `${JSON.stringify(metrics, null, 2)}\n`);
