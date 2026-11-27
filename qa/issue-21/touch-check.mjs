import { chromium } from "playwright";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
const browser = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  recordVideo: { dir: "qa/issue-21/browser-touch", size: { width: 390, height: 844 } },
});
try {
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:5183/qa/issue-21/index.html", { waitUntil: "networkidle" });
  const cdp = await context.newCDPSession(page);
  const results = [];
  async function swipe(reverse = false) {
    const from = reverse ? 180 : 700,
      to = reverse ? 700 : 180;
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: 200, y: from }],
    });
    for (let i = 1; i <= 12; i++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: 200, y: from + ((to - from) * i) / 12 }],
      });
      await page.waitForTimeout(55);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(300);
  }
  for (const [id, selector] of [
    ["gallery", ".plp-photo-selectors button"],
    ["champions", ".plp-champions-selectors button"],
  ]) {
    await page.evaluate((id) => {
      const s = document.getElementById(id);
      scrollTo(0, s.getBoundingClientRect().top + scrollY);
    }, id);
    await page.waitForTimeout(100);
    const seen = new Set([0]);
    for (let i = 0; i < 7; i++) {
      await swipe();
      seen.add(
        await page
          .locator(`#${id}`)
          .evaluate(
            (s, selector) =>
              [...s.querySelectorAll(selector)].findIndex(
                (b) => b.getAttribute("aria-pressed") === "true",
              ),
            selector,
          ),
      );
    }
    assert.deepEqual([...seen].sort(), [0, 1, 2], `${id} touch visits every slide`);
    for (let i = 0; i < 7; i++) await swipe(true);
    const active = await page
      .locator(`#${id}`)
      .evaluate(
        (s, selector) =>
          [...s.querySelectorAll(selector)].findIndex(
            (b) => b.getAttribute("aria-pressed") === "true",
          ),
        selector,
      );
    assert.equal(active, 0);
    results.push({ id, forward: [...seen], reverse: active });
  }
  await writeFile("qa/issue-21/touch-results.json", JSON.stringify(results, null, 2));
  console.log("PASS actual CDP touch forward/reverse", results);
} finally {
  await context.close();
  await browser.close();
}
