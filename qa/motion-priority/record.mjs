import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, firefox, webkit } from "playwright";
const [engine = "chromium", base = "http://localhost:4194", mode = "gallery", label = "local"] =
  process.argv.slice(2);
const out = `qa/motion-priority/${label}-${engine}-${mode}`;
await mkdir(out, { recursive: true });
const browser = await { chromium, firefox, webkit }[engine].launch(
  engine === "chromium"
    ? { executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" }
    : {},
);
const results = [];
try {
  for (const width of [1440, 390]) {
    const height = width === 390 ? 844 : 900;
    const context = await browser.newContext({
      viewport: { width, height },
      recordVideo: { dir: `${out}/${width}`, size: { width, height } },
      reducedMotion: "no-preference",
    });
    const page = await context.newPage();
    const startup=[];
    page.on('response', response => { if(response.status()>=400 && new URL(response.url()).origin===new URL(base).origin) startup.push({path:new URL(response.url()).pathname,status:response.status()}); });
    await page.goto(base, { waitUntil: "domcontentloaded", timeout: 60000 });
    try { await page.waitForSelector(".plp-editorial-dots button", { timeout: 60000 }); }
    catch(error) { await page.screenshot({path:`${out}/startup-${width}.png`}); await writeFile(`${out}/startup-${width}.json`,JSON.stringify({startup,body:(await page.locator('body').innerText()).slice(0,500)},null,2)); throw error; }
    await page.evaluate(() => document.fonts.ready);
    if (mode === "gallery" || mode === "acceptance") {
      await page.waitForSelector('.plp-photo-track[data-scroll-driven="true"]');
      await page.mouse.move(width / 2, height / 2);
      const samples = [];
      for (const p of [0.05, 0.42, 0.75, 0.96, 1.12, 0.96, 0.75, 0.42, 0.05]) {
        const geometry = await page.locator(".plp-photo-track").evaluate((el) => ({
          top: el.getBoundingClientRect().top + scrollY,
          travel: el.offsetHeight - innerHeight,
          y: scrollY,
        }));
        const target = geometry.top + geometry.travel * p;
        if (samples.length === 0)
          await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), target);
        else {
          for (let step = 0; step < 10; step++) {
            const y = await page.evaluate(() => scrollY);
            await page.mouse.wheel(0, (target - y) / (10 - step));
            await page.waitForTimeout(40);
          }
        }
        await page.waitForTimeout(450);
        const state = await page.locator("#gallery").evaluate((el) => ({
          y: scrollY,
          trackTop: el.querySelector(".plp-photo-track").getBoundingClientRect().top,
          active: [...el.querySelectorAll(".plp-photo-selectors button")].findIndex(
            (b) => b.getAttribute("aria-pressed") === "true",
          ),
          top: el.querySelector(".plp-photo-stage").getBoundingClientRect().top,
          text: el.querySelector(".plp-photo-story:not([aria-hidden])")?.textContent,
        }));
        samples.push({ p, ...state });
        await page.screenshot({ path: `${out}/${width}-${samples.length}.png` });
        if (p <= 1) {
          assert.equal(
            state.active,
            Math.min(2, Math.floor(p * 3)),
            JSON.stringify({ p, geometry, state }),
          );
          assert.ok(Math.abs(state.top) < 2);
        } else assert.ok(state.top < 0);
      }
      await page.locator(".plp-photo-selectors button").nth(2).click();
      await page.waitForTimeout(400);
      assert.equal(
        await page.locator('.plp-photo-selectors button[aria-pressed="true"]').innerText(),
        await page.locator(".plp-photo-selectors button").nth(2).innerText(),
      );
      results.push({ kind: "gallery", width, samples, manual: true });
    }
    if (mode !== "gallery") {
      await page.locator(".plp-editorial-review").scrollIntoViewIfNeeded();
      await page.mouse.move(5, 5);
      const samples = await page.evaluate(async () => {
        const observations = [];
        const start = performance.now();
        let last = "";
        while (performance.now() - start < 41000) {
          const figures = [...document.querySelectorAll(".plp-editorial-review-story")];
          const current = figures.find((el) => el.getAttribute("aria-hidden") !== "true");
          const text = current?.textContent;
          const animations = current?.getAnimations() ?? [];
          const leaving = document.querySelector(".plp-editorial-review-story.is-leaving");
          if (text !== last || animations.length) {
            observations.push({
              at: performance.now() - start,
              text,
              entering: current?.className,
              transform: current ? getComputedStyle(current).transform : null,
              outTransform: leaving ? getComputedStyle(leaving).transform : null,
              opacity: current ? getComputedStyle(current).opacity : null,
              outgoing: !!leaving,
              quoteMarks: document.querySelectorAll(".plp-editorial-quote-mark").length,
              height: document.querySelector(".plp-editorial-review").getBoundingClientRect()
                .height,
              dot: document
                .querySelector('.plp-editorial-dots [aria-pressed="true"]')
                ?.getAttribute("aria-posinset"),
            });
            last = text;
          }
          await new Promise((resolve) => setTimeout(resolve, 40));
        }
        return observations;
      });
      assert.ok(
        new Set(samples.map((s) => s.text)).size >= 5,
        "four automatic transitions required",
      );
      if (label !== "baseline") {
        const translated = (value) =>
          value?.startsWith("matrix(") && Math.abs(Number(value.slice(7, -1).split(",")[4])) > 1;
        assert.ok(
          samples.some((s) => s.outgoing && translated(s.transform) && translated(s.outTransform)),
          "both incoming and outgoing translation required",
        );
        assert.ok(
          samples.every((sample) => sample.quoteMarks === 1),
          "decorative quote stays outside moving layers",
        );
      }
      const selected = () =>
        page
          .locator('.plp-editorial-dots [aria-pressed="true"]')
          .getAttribute("aria-posinset")
          .then(Number);
      const lastDot = page.locator(".plp-editorial-dots button").last();
      await lastDot.click();
      const manual = await selected();
      await page.waitForTimeout(7500);
      assert.notEqual(await selected(), manual, "pointer navigation resumes autoplay");
      await page.locator(".plp-editorial-dots button").first().focus();
      const total = Number(
        await page.locator(".plp-editorial-dots button").first().getAttribute("aria-setsize"),
      );
      for (let next = await selected(); next < total; next++)
        await page.keyboard.press("ArrowRight");
      assert.equal(await selected(), total);
      await page.evaluate(() => document.activeElement.blur());
      await page.waitForTimeout(7500);
      assert.equal(await selected(), 1, "final review automatically loops to first");
      await page.emulateMedia({ reducedMotion: "reduce" });
      const before = await selected();
      await page.waitForTimeout(7500);
      assert.equal(await selected(), before, "reduced motion does not autoplay");
      await page.locator(".plp-editorial-dots button").last().click();
      assert.notEqual(await selected(), before);
      results.push({
        kind: "reviews",
        width,
        samples,
        manualResumption: true,
        automaticLoop: true,
        reducedMotion: true,
      });
    }
    await context.close();
    console.log(JSON.stringify({ engine, mode, label, width, result: "PASS" }));
  }
} finally {
  await writeFile(`${out}/result.json`, JSON.stringify(results, null, 2));
  await browser.close();
}
