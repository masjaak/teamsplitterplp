import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";

const out = "qa/final-gallery-review/touch";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  recordVideo: { dir: out, size: { width: 390, height: 844 } },
});
try {
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:5186/qa/final-gallery-review/index.html");
  await page.waitForFunction(
    () => document.querySelector(".plp-photo-track")?.dataset.scrollDriven === "true",
  );
  await page.evaluate(() =>
    scrollTo(0, document.querySelector("#gallery").getBoundingClientRect().top + scrollY),
  );
  const cdp = await context.newCDPSession(page);
  const seen = new Set([0]);
  const states = [];
  const active = () =>
    page
      .locator("#gallery")
      .evaluate((e) =>
        [...e.querySelectorAll("button")].findIndex(
          (b) => b.getAttribute("aria-pressed") === "true",
        ),
      );
  for (const reverse of [false, true]) {
    for (let swipe = 0; swipe < 7; swipe++) {
      const start = reverse ? 180 : 700;
      const end = reverse ? 700 : 180;
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: 200, y: start }],
      });
      for (let step = 1; step <= 12; step++) {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x: 200, y: start + ((end - start) * step) / 12 }],
        });
        await page.waitForTimeout(55);
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(350);
      const state = { reverse, active: await active(), y: await page.evaluate(() => scrollY) };
      states.push(state);
      if (!reverse) seen.add(state.active);
    }
    if (!reverse) {
      assert.deepEqual([...seen].sort(), [0, 1, 2]);
      assert.ok(
        await page
          .locator("[data-after-gallery]")
          .evaluate((e) => e.getBoundingClientRect().top < innerHeight),
      );
    }
  }
  assert.equal(await active(), 0);
  await writeFile(`${out}/result.json`, JSON.stringify(states, null, 2));
  console.log("PASS touch: all three slides, natural release, complete reverse");
} finally {
  await context.close();
  await browser.close();
}
