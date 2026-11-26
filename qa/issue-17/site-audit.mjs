import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const [url, engine = "chromium", directory = "qa/issue-17/production-matrix/site", authFile] = process.argv.slice(2);
const output = resolve(directory);
await mkdir(output, { recursive: true });
const browser = await ({ chromium, firefox, webkit })[engine].launch({ headless: false,
  ...(engine === "chromium" ? { executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" } : {}) });
const results = [];
try {
  for (const width of [1440, 390]) {
    const height = width === 390 ? 844 : 900;
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "no-preference", recordVideo: { dir: output, size: { width, height } } });
    if (authFile) {
      const auth = JSON.parse(await readFile(authFile, "utf8"));
      assert.equal(new URL(auth.url).origin, new URL(url).origin);
      assert.ok((await context.request.get(auth.url, { maxRedirects: 0 })).status() < 400);
    }
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.locator("#reviews").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector(".plp-editorial-dots button")?.getAttribute("aria-setsize") === "20");
    await page.mouse.move(5, 5);
    const selected = () => page.locator(".plp-editorial-dots [aria-pressed=true]").getAttribute("aria-posinset");
    const before = await selected();
    await page.waitForFunction(pos => document.querySelector(".plp-editorial-dots [aria-pressed=true]")?.getAttribute("aria-posinset") !== pos, before, { timeout: 12_000 });
    const autoplay = await selected();
    await page.locator(".plp-editorial-rotation").click();
    await page.waitForFunction(() => document.querySelector(".plp-editorial-rotation").getAttribute("aria-pressed") === "true");
    const paused = await selected();
    await page.locator(".plp-editorial-dots [aria-pressed=true]").focus();
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(pos => document.querySelector(".plp-editorial-dots [aria-pressed=true]").getAttribute("aria-posinset") !== pos, paused);
    const manual = await selected();
    let referenceFound = false;
    for (let step = 0; step < 21; step++) {
      referenceFound = await page.locator(".plp-editorial-review-story:not([aria-hidden=true]) figcaption").innerText().then(t => t.includes("@omoiyari"));
      if (referenceFound) break;
      const position = await selected();
      await page.locator(".plp-editorial-dots [aria-pressed=true]").focus();
      await page.keyboard.press("ArrowRight");
      await page.waitForFunction(pos => document.querySelector(".plp-editorial-dots [aria-pressed=true]").getAttribute("aria-posinset") !== pos, position);
    }
    assert.ok(referenceFound, "same authentic native review is available");
    await page.locator(".plp-editorial-review-story.is-leaving").waitFor({ state: "detached" });
    await page.evaluate(() => document.fonts.ready);
    const quote = await page.locator(".plp-editorial-review-story:not([aria-hidden=true]) blockquote").innerText();
    assert.equal(quote, "seru banget ini grup PLP, dari awalnya main santai buat fun sampai bisa ngobrolin apa aja.");
    await page.locator("#reviews").screenshot({ path: resolve(output, `native-review-${width}.png`) });
    await page.locator("#champions").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => { const i = document.querySelector("#champions img"); return i?.complete && i.naturalWidth > 0; });
    await page.locator("#champions").screenshot({ path: resolve(output, `champions-${width}.png`) });
    const champions = await page.locator(".plp-champions-artwork").evaluate(e => ({ width: e.getBoundingClientRect().width, height: e.getBoundingClientRect().height }));
    await page.locator("#gallery").scrollIntoViewIfNeeded();
    const gallery = await page.locator("#gallery").evaluate(e => {
      const stage = e.querySelector(".plp-photo-stage").getBoundingClientRect();
      return { empty: e.dataset.empty, width: stage.width, height: stage.height,
        captions: e.querySelectorAll("figcaption").length, watermark: Boolean(e.querySelector(".plp-photo-empty-emblem")),
        artificialPin: Boolean(e.querySelector('[data-scroll-driven="true"]')) };
    });
    assert.equal(gallery.empty, "true");
    assert.ok(Math.abs(gallery.height - height) < 2);
    assert.equal(gallery.captions, 0);
    assert.equal(gallery.watermark, false);
    assert.equal(gallery.artificialPin, false);
    await page.locator("#gallery").screenshot({ path: resolve(output, `empty-gallery-${width}.png`) });
    await page.evaluate(() => document.activeElement.blur());
    const closing = [];
    for (const [state, p] of [["C0", 0.05], ["C1", 0.2], ["C2", 0.5], ["C3", 0.7], ["C4", 0.85], ["C5", 0.99], ["C2", 0.5]]) {
      await page.evaluate(p => { const s = document.querySelector(".plp-closing"); scrollTo({ top: s.getBoundingClientRect().top + scrollY + p * innerHeight * 1.6, behavior: "instant" }); }, p);
      await page.waitForFunction(state => document.querySelector(".plp-closing").dataset.motionState === state, state);
      closing.push(state);
      if (state === "C5") await page.screenshot({ path: resolve(output, `closing-${width}.png`) });
    }
    results.push({ width, height, reviews: { total: 20, before, autoplay, paused, manual, referenceFound, quote }, champions, gallery, closing });
    await context.close();
    console.log(`PASS ${engine} ${width}px: actual reviews, native quote, Champions, empty Gallery, preserved closing`);
  }
  await writeFile(resolve(output, "results.json"), JSON.stringify(results, null, 2));
} finally { await browser.close(); }
