import assert from "node:assert/strict";
import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
const flag = "/private/tmp/plp-21-production-ready.flag",
  dir = "qa/issue-21/browser-upgrade";
assert.equal(existsSync(flag), false, "upgrade signal must be fresh");
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  recordVideo: { dir, size: { width: 390, height: 844 } },
});
try {
  const page = await context.newPage();
  await page.goto("https://pakloginpak.web.id/", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () =>
      document.querySelector(".plp-editorial-dots button")?.getAttribute("aria-setsize") === "20",
  );
  await page.locator("#champions").scrollIntoViewIfNeeded();
  const before = await page.locator(".plp-champions-selectors button").count();
  assert.equal(before, 1, "verified old release has one champion");
  await page.screenshot({ path: `${dir}/before.png` });
  console.log("READY old production cached; waiting for verified deployment signal");
  for (let i = 0; !existsSync(flag); i++) {
    assert.ok(i < 1800, "deployment signal timeout");
    await delay(1000);
  }
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => document.querySelectorAll(".plp-champions-selectors button").length === 3,
    null,
    { timeout: 30000 },
  );
  await page.locator("#champions").scrollIntoViewIfNeeded();
  assert.ok(
    (await page.locator(".plp-editorial-rotation").getAttribute("class")).includes("sr-only"),
  );
  const gallery = await page
    .locator(".plp-photo-stage")
    .evaluate((e) => e.getBoundingClientRect().height);
  assert.equal(gallery, 844);
  await page.getByRole("button", { name: /Kerja Bakti Turtle.*Season 3/ }).click();
  await page.waitForFunction(
    () =>
      document.querySelector("#champions img")?.complete &&
      document.querySelector("#champions img")?.naturalWidth > 0,
  );
  await page.screenshot({ path: `${dir}/after.png` });
  await writeFile(
    `${dir}/results.json`,
    JSON.stringify(
      { status: "PASS", before, after: 3, fullscreenGallery: gallery, hiddenStandalonePause: true },
      null,
      2,
    ),
  );
  console.log("PASS actual old-cache upgrade to three-season slideshow");
} finally {
  await context.close();
  await browser.close();
}
