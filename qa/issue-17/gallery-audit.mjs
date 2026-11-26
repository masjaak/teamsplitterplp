import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const engine = process.argv[2] ?? "chromium";
const output = resolve(`qa/issue-17/gallery-matrix/${engine}`);
await mkdir(output, { recursive: true });
const browser = await ({ chromium, firefox, webkit })[engine].launch({ headless: false,
  ...(engine === "chromium" ? { executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" } : {}) });
const results = [];
try {
  for (const width of [1440, 390]) {
    const viewport = { width, height: width === 390 ? 844 : 900 };
    const context = await browser.newContext({ viewport, reducedMotion: "no-preference", recordVideo: { dir: output, size: viewport } });
    const page = await context.newPage();
    await page.goto("http://127.0.0.1:5190/qa/landing-pen-sync/gallery-motion-qa.html", { waitUntil: "networkidle" });
    await page.waitForFunction(() => document.querySelector(".plp-photo-track")?.dataset.scrollDriven === "true");
    const states = [];
    const top = await page.locator(".plp-photo-track").evaluate(e => e.getBoundingClientRect().top + scrollY);
    const travel = await page.locator(".plp-photo-track").evaluate(e => parseFloat(e.style.getPropertyValue("--plp-story-travel")));
    for (const index of [0, 1, 2, 3, 4, 3, 2, 1, 0]) {
      await page.evaluate(y => scrollTo({ top: y, behavior: "instant" }), top + (index + 0.4) / 5 * travel);
      const label = `QA ONLY · Story ${String(index + 1).padStart(2, "0")}`;
      await page.waitForFunction(label => document.querySelector(".plp-photo-selectors [aria-pressed=true] strong")?.textContent === label, label);
      const state = await page.evaluate(() => {
        const stage = document.querySelector(".plp-photo-stage");
        const rect = stage.getBoundingClientRect();
        const selector = document.querySelector(".plp-photo-selectors");
        const selection = selector.getBoundingClientRect();
        return { top: rect.top, height: rect.height, width: rect.width,
          selected: selector.querySelector("[aria-pressed=true] strong")?.textContent,
          selector: { x: selection.left, y: selection.top },
          captions: stage.querySelectorAll("figcaption").length,
          overflow: document.documentElement.scrollWidth > innerWidth };
      });
      assert.ok(Math.abs(state.top) < 2, "Gallery stays pinned through each story");
      assert.ok(Math.abs(state.height - viewport.height) < 2, "Gallery keeps full viewport height");
      assert.equal(state.captions, 0);
      assert.equal(state.overflow, false);
      states.push(state);
      if (index === 4) await page.screenshot({ path: resolve(output, `story-5-${width}.png`) });
    }
    await page.evaluate(y => scrollTo({ top: y, behavior: "instant" }), top + travel + viewport.height);
    await page.waitForFunction(() => document.querySelector("#qa-gallery-next").getBoundingClientRect().top < innerHeight);
    const release = await page.evaluate(() => ({
      galleryBottom: document.querySelector(".plp-photo-stage").getBoundingClientRect().bottom,
      nextTop: document.querySelector("#qa-gallery-next").getBoundingClientRect().top,
    }));
    // WebKit rounds maximum scroll to whole pixels after fractional svh layout.
    const released = release.galleryBottom <= 1 && Math.abs(release.nextTop) <= 1;
    if (!released) console.log(await page.evaluate(() => ({ scrollY, viewport: innerHeight,
      stage: document.querySelector(".plp-photo-stage").getBoundingClientRect().toJSON(),
      next: document.querySelector("#qa-gallery-next").getBoundingClientRect().toJSON(),
      documentHeight: document.documentElement.scrollHeight })));
    assert.equal(released, true, "Gallery releases naturally after the last story");
    results.push({ width, states, released, release, fixture: "QA ONLY synthetic illustrations; not member photographs" });
    await context.close();
  }
  await writeFile(resolve(output, "results.json"), JSON.stringify(results, null, 2));
  console.log(`PASS ${engine}: five stories, reverse scroll, full viewport, no captions, natural release`);
} finally { await browser.close(); }
