import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const output = resolve("qa/issue-17/parity");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
const context = await browser.newContext({ reducedMotion: "reduce" });
const page = await context.newPage();
const results = [];
try {
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const [name, path, selector] of [
      ["reviews", "/qa/landing-pen-sync/reviews-motion-qa.html", "#reviews"],
      ["champions-fallback", "/qa/issue-17/champions.html", "#champions"],
      ["champions-published", "/qa/issue-17/champions.html?published", "#champions"],
    ]) {
      await page.goto("http://127.0.0.1:5190" + path, { waitUntil: "networkidle" });
      await page.addStyleTag({ content: "html,body{margin:0}" });
      await page.evaluate(() => document.fonts.ready);
      if (name === "reviews") await page.evaluate(() => document.fonts.load('700 32px "PLP Review Bricolage"'));
      await page.locator(selector).waitFor();
      await page.waitForFunction(() => [...document.images].every(i => i.complete && i.naturalWidth > 0));
      const metrics = await page.evaluate(selector => {
        const frame = e => {
          if (!e) return null;
          const r = e.getBoundingClientRect(), s = getComputedStyle(e);
          return { x:r.x, y:r.y, width:r.width, height:r.height, font:s.fontFamily, size:s.fontSize,
            lineHeight:s.lineHeight, tracking:s.letterSpacing, padding:s.padding, background:s.backgroundColor };
        };
        return { section:frame(document.querySelector(selector)),
          artwork:frame(document.querySelector(".plp-champions-artwork")),
          heading:frame(document.querySelector("#champions-title")),
          surface:frame(document.querySelector(".plp-editorial-review")),
          quote:frame(document.querySelector("blockquote")),
          author:frame(document.querySelector("figcaption")),
          controls:frame(document.querySelector(".plp-editorial-review-controls")) };
      }, selector);
      assert.equal(Math.round(metrics.section.width), width);
      if (name === "reviews") {
        const native = { 1440: [1280, 532, 192], 768: [688, 493, 153], 390: [342, 445, 185] }[width];
        assert.equal(metrics.surface.width, native[0]);
        // Pen rounds font line boxes; browser layout retains fractional pixels.
        assert.ok(Math.abs(metrics.surface.height - native[1]) < 2, "native testimonial card height");
        assert.ok(Math.abs(metrics.quote.height - native[2]) < 2, "native quote line count and height");
      } else {
        const native = { 1440: [784, 601], 768: [688, 401.2343], 390: [342, 206.4857] }[width];
        assert.equal(metrics.artwork.width, native[0]);
        assert.ok(Math.abs(metrics.artwork.height - native[1]) < 1, "native championship artwork stage");
      }
      await page.locator(selector).screenshot({ path: resolve(output, `${name}-${width}.png`) });
      results.push({ name, width, ...metrics });
    }
  }
  await writeFile(resolve(output, "metrics.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
} finally { await browser.close(); }
