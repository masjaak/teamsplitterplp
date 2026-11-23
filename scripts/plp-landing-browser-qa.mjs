import { chromium } from "playwright";
import fs from "node:fs/promises";

const url = process.env.PLP_VISUAL_URL;
const isLocal = /^http:\/\/127\.0\.0\.1:\d+\/?$/.test(url ?? "");
if (!url?.startsWith("https://") && !isLocal)
  throw new Error("PLP_VISUAL_URL must be HTTPS or HTTP on 127.0.0.1 only");

await fs.mkdir("qa/production-visual", { recursive: true });
const browser = await chromium.launch({ headless: true });
let failed = false;
try {
  for (const viewport of [
    { width: 1440, height: 900, name: "desktop" },
    { width: 390, height: 844, name: "mobile" },
  ]) {
    const page = await browser.newPage({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: 1,
      reducedMotion: "no-preference",
    });
    const jsErrors = [];
    page.on("pageerror", (error) => jsErrors.push(error.message));
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 50000 });
    if (!response?.ok()) throw new Error(`Preview returned ${response?.status()}`);
    await page.waitForTimeout(1400);
    await page.screenshot({
      path: `qa/production-visual/${viewport.name}-preflight.png`,
      fullPage: false,
    });
    const pageInfo = {
      requestedUrl: url,
      navigatedUrl: page.url(),
      title: await page.title(),
      bodyExcerpt: (await page.locator("body").innerText()).slice(0, 380),
    };
    console.log("Preview browser preflight", JSON.stringify(pageInfo));
    await fs.writeFile(
      `qa/production-visual/${viewport.name}-preflight.json`,
      JSON.stringify(pageInfo, null, 2),
    );
    await page.locator("#hero-title").waitFor({ timeout: 8000 });
    await page.waitForTimeout(1200);
    const selectors = ["#home", "#mabar", "#gallery", "#map", "#champions", "#merch", "#reviews", "#join", ".plp-public-footer"];
    const missing = [];
    for (const selector of selectors) {
      if (!(await page.locator(selector).count())) missing.push(selector);
    }
    if (missing.length) throw new Error(`${viewport.name} missing sections: ${missing.join(", ")}`);
    const hero = await page.locator("#home").getAttribute("data-poster-only");
    if (hero !== "true") throw new Error(`${viewport.name} unverified WebGL enabled: ${hero}`);
    if (await page.locator(".plp-closing-prelude").count())
      throw new Error(`${viewport.name} oversized closing marquee still present`);
    if (!(await page.locator(".plp-public-footer-simple").count()))
      throw new Error(`${viewport.name} compact footer missing`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    if (overflow) throw new Error(`${viewport.name} horizontal overflow`);
    for (const name of ["home", "mabar", "gallery", "join"]) {
      const locator = page.locator(`#${name}`);
      await locator.scrollIntoViewIfNeeded();
      await page.waitForTimeout(350);
      await locator.screenshot({ path: `qa/production-visual/${viewport.name}-${name}.png`, timeout: 30000 });
    }
    await page.screenshot({ path: `qa/production-visual/${viewport.name}-full.png`, fullPage: true, timeout: 40000 });
    const record = { viewport, heroPoster: hero, horizontalOverflow: overflow, jsErrors };
    await fs.writeFile(`qa/production-visual/${viewport.name}-report.json`, JSON.stringify(record, null, 2));
    if (jsErrors.length) throw new Error(`${viewport.name} JS errors: ${jsErrors.slice(0, 5).join(" | ")}`);
    await page.close();
  }
} catch (error) {
  failed = true;
  console.error(error);
} finally {
  await browser.close();
}
if (failed) process.exitCode = 1;
