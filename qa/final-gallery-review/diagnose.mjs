import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const out = "qa/final-gallery-review/baseline";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  reducedMotion: "no-preference",
  recordVideo: { dir: out, size: { width: 1440, height: 900 } },
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
try {
  const response = page.waitForResponse(
    (r) => r.url().includes("plp_public_landing_summary_v1") && r.ok(),
  );
  await page.goto("https://www.pakloginpak.web.id/", { waitUntil: "domcontentloaded" });
  const summary = await (await response).json();
  await writeFile(`${out}/public-summary.json`, JSON.stringify(summary, null, 2));
  assert.ok(summary.reviews.length > 1);
  await page.waitForFunction(() => document.querySelector(".plp-editorial-dots button"));
  await page.evaluate(() => document.fonts.ready);
  await page.locator("#gallery").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/gallery-1440.png` });
  await page.locator("#reviews").scrollIntoViewIfNeeded();
  const selected = () =>
    page.locator(".plp-editorial-dots [aria-pressed=true]").getAttribute("aria-posinset");
  const transitions = [{ index: await selected(), time: Date.now() }];
  for (let i = 0; i < 4; i++) {
    const before = await selected();
    await page.waitForFunction(
      (value) =>
        document
          .querySelector(".plp-editorial-dots [aria-pressed=true]")
          ?.getAttribute("aria-posinset") !== value,
      before,
      { timeout: 10000 },
    );
    transitions.push({ index: await selected(), time: Date.now() });
  }
  await page.screenshot({ path: `${out}/reviews-four-auto.png` });
  await page.locator(".plp-editorial-dots button[aria-pressed=false]").last().click();
  const manual = await selected();
  await page.waitForTimeout(8000);
  const after = await selected();
  const result = {
    url: page.url(),
    publicReviews: summary.reviews.length,
    gallery: summary.photoStories ?? "absent from public payload",
    transitions,
    manual,
    after,
    pointerResumed: manual !== after,
    focus: await page.evaluate(() => ({
      tag: document.activeElement.tagName,
      label: document.activeElement.getAttribute("aria-label"),
      keyboardVisible: document.activeElement.matches(":focus-visible"),
    })),
    live: await page.locator(".plp-editorial-review-quotes").getAttribute("aria-live"),
    errors,
  };
  await page.screenshot({ path: `${out}/reviews-after-pointer.png` });
  await writeFile(`${out}/result.json`, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} finally {
  await context.close();
  await browser.close();
}
