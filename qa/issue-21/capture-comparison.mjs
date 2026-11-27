import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: width === 390 ? 844 : 900 },
      reducedMotion: "reduce",
    });
    await page.goto("http://127.0.0.1:5183/qa/issue-21/index.html");
    await page.evaluate(() => document.fonts.ready);
    await page.getByRole("button", { name: /Kredit Immortal/ }).click();
    await page.waitForFunction(
      () =>
        document.querySelector("#champions img")?.complete &&
        document.querySelector("#champions img")?.naturalWidth > 0,
    );
    await page
      .locator(".plp-champions-stage")
      .screenshot({ path: `qa/issue-21/champions-native-season2-${width}.png` });
    const index = 15;
    await page.locator(".plp-editorial-dots [aria-pressed=true]").focus();
    for (let i = 0; i < index; i++) {
      const before = await page
        .locator(".plp-editorial-dots [aria-pressed=true]")
        .getAttribute("aria-posinset");
      await page.keyboard.press("ArrowRight");
      await page.waitForFunction(
        (before) =>
          document
            .querySelector(".plp-editorial-dots [aria-pressed=true]")
            ?.getAttribute("aria-posinset") !== before,
        before,
      );
    }
    await page.waitForTimeout(250);
    assert.match(
      await page.locator(".plp-editorial-review-story:not([aria-hidden]) figcaption").innerText(),
      /@omoiyari/,
    );
    await page.evaluate(() => document.activeElement.blur());
    await page.locator("#reviews").screenshot({ path: `qa/issue-21/reviews-native-${width}.png` });
    await page.close();
  }
} finally {
  await browser.close();
}
