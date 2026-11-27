import assert from "node:assert/strict";
import { chromium, webkit, firefox } from "playwright";
import { mkdir, readFile, writeFile } from "node:fs/promises";
const [url, label = "production", authFile] = process.argv.slice(2);
assert.ok(url?.startsWith("https://"));
const out = `qa/issue-21/browser-${label}`;
await mkdir(out, { recursive: true });
const expected = JSON.parse(await readFile("qa/issue-21-live-summary.json", "utf8")).reviews;
const results = [];
async function authorizePreview(context) {
  if (!authFile) return;
  const auth = JSON.parse(await readFile(authFile, "utf8"));
  assert.equal(new URL(auth.url).origin, new URL(url).origin);
  assert.ok((await context.request.get(auth.url, { timeout: 60000 })).ok());
  // Manifest requests omit browser credentials; relay the real authenticated response.
  await context.route(`${new URL(url).origin}/manifest.webmanifest*`, async (route) => {
    const response = await context.request.get(route.request().url());
    await route.fulfill({ response });
  });
}
for (const [engine, driver] of Object.entries({ chromium, webkit, firefox }).filter(
  ([engine]) => !process.env.QA_ENGINE || engine === process.env.QA_ENGINE,
)) {
  const browser = await driver.launch({
    headless: true,
    ...(engine === "chromium"
      ? { executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" }
      : {}),
  });
  try {
    for (const width of [390, 1440]) {
      const height = width === 390 ? 844 : 900,
        dir = `${out}/${engine}-${width}`;
      await mkdir(dir, { recursive: true });
      const context = await browser.newContext({
        viewport: { width, height },
        reducedMotion: "no-preference",
        serviceWorkers: authFile ? "block" : "allow",
        recordVideo: { dir, size: { width, height } },
      });
      const page = await context.newPage();
      await page.bringToFront();
      const errors = [],
        failedMedia = [];
      let liveReviews;
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("response", (r) => {
        if (r.ok() && r.url().includes("plp_public_landing_summary_v1"))
          void r
            .json()
            .then((data) => {
              liveReviews = data.reviews;
            })
            .catch((error) => errors.push(`Invalid public response: ${error.message}`));
        if (r.status() >= 400 && r.url().includes("img.clerk.com"))
          failedMedia.push({ status: r.status(), host: "img.clerk.com" });
      });
      const row = { engine, width, errors, failedMedia };
      try {
        await authorizePreview(context);
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
        await page.waitForFunction(
          () => document.querySelector('.plp-editorial-dots [aria-setsize="20"]'),
          null,
          { timeout: 30000 },
        );
        await page.evaluate(() => document.fonts.ready);
        await page.locator("#gallery").scrollIntoViewIfNeeded();
        const gallery = await page.locator("#gallery").evaluate((e) => ({
          empty: e.dataset.empty,
          height: e.querySelector(".plp-photo-stage").getBoundingClientRect().height,
          gap: e.nextElementSibling.getBoundingClientRect().top - e.getBoundingClientRect().bottom,
          artificialPin: !!e.querySelector("[data-scroll-driven=true]"),
        }));
        assert.equal(gallery.empty, "true");
        assert.ok(Math.abs(gallery.height - height) < 2);
        assert.ok(Math.abs(gallery.gap) < 2);
        assert.equal(gallery.artificialPin, false);
        row.gallery = gallery;
        await page.screenshot({ path: `${dir}/gallery-empty.png` });
        await page.waitForFunction(
          () => document.querySelector(".plp-champions-track")?.dataset.scrollDriven === "true",
        );
        await page.evaluate(() => {
          window.__plpFrameSamples = [];
          window.__plpMeasureFrames = true;
          let last;
          const frame = (time) => {
            if (last !== undefined) window.__plpFrameSamples.push(time - last);
            last = time;
            if (window.__plpMeasureFrames) requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        });
        row.champions = [];
        for (const [p, season] of [
          [0, 1],
          [0.4, 2],
          [0.75, 3],
          [0.99, 3],
          [1.1, 3],
          [0.75, 3],
          [0.4, 2],
          [0, 1],
        ]) {
          await page.evaluate((p) => {
            const e = document.querySelector("#champions");
            scrollTo({
              top: e.getBoundingClientRect().top + scrollY + p * 3 * innerHeight,
              behavior: "instant",
            });
          }, p);
          await page.waitForFunction(
            (season) =>
              document
                .querySelector("#champions [aria-pressed=true]")
                ?.textContent.includes(`Season ${season}`),
            season,
          );
          await page.waitForFunction(
            () => {
              const i = document.querySelector("#champions img");
              return i?.complete && i.naturalWidth > 0;
            },
            null,
            { timeout: 30000 },
          );
          await page.waitForTimeout(400);
          const state = await page.locator("#champions").evaluate((e) => ({
            stage: e.querySelector(".plp-champions-stage").getBoundingClientRect().toJSON(),
            winner: e.querySelector("h3").textContent,
            image: e.querySelector("img").currentSrc,
            caption: e.querySelector("[aria-pressed=true]").textContent,
          }));
          assert.ok(Math.abs(state.stage.height - height) < 2);
          if (p <= 1) assert.ok(Math.abs(state.stage.top) < 2);
          else assert.ok(state.stage.top < 0);
          row.champions.push({ p, season, ...state });
          await page.screenshot({ path: `${dir}/champions-${p}.png` });
        }
        row.scrollFrames = await page.evaluate(() => {
          window.__plpMeasureFrames = false;
          const samples = window.__plpFrameSamples.sort((a, b) => a - b);
          return {
            count: samples.length,
            p50: samples[Math.floor(samples.length * 0.5)],
            p95: samples[Math.floor(samples.length * 0.95)],
          };
        });
        await page.locator("#reviews").scrollIntoViewIfNeeded();
        await page.mouse.move(1, 1);
        const selected = () =>
          page.locator(".plp-editorial-dots [aria-pressed=true]").getAttribute("aria-posinset");
        row.autoplay = [await selected()];
        for (let i = 0; i < 3; i++) {
          const before = await selected();
          await page.waitForFunction(
            (before) =>
              document
                .querySelector(".plp-editorial-dots [aria-pressed=true]")
                ?.getAttribute("aria-posinset") !== before,
            before,
            { timeout: 12000 },
          );
          await page.waitForTimeout(250);
          row.autoplay.push(await selected());
          const position = Number(await selected()) - 1;
          const review = Boolean(authFile)
            ? (liveReviews?.[position] ?? expected[position])
            : expected[position];
          const figure = page.locator(".plp-editorial-review-story:not([aria-hidden])");
          assert.ok((await figure.locator("figcaption").innerText()).includes(review.username));
          const img = figure.locator(".plp-editorial-avatar img");
          if (await img.count()) assert.equal(await img.getAttribute("src"), review.avatarUrl);
          if (position === 1 && (review.avatarUrl || !authFile)) {
            await page.waitForFunction(() => {
              const i = document.querySelector(
                ".plp-editorial-review-story:not([aria-hidden]) img",
              );
              return i?.complete && i.naturalWidth > 0;
            });
            await page.screenshot({ path: `${dir}/author-photo.png` });
          }
        }
        await page.locator(".plp-editorial-dots [aria-pressed=true]").focus();
        const before = await selected();
        await page.keyboard.press("ArrowRight");
        await page.waitForFunction(
          (before) =>
            document
              .querySelector(".plp-editorial-dots [aria-pressed=true]")
              ?.getAttribute("aria-posinset") !== before,
          before,
        );
        row.manual = await selected();
        await page.evaluate(() => document.activeElement.blur());
        await page.waitForFunction(
          (before) =>
            document
              .querySelector(".plp-editorial-dots [aria-pressed=true]")
              ?.getAttribute("aria-posinset") !== before,
          row.manual,
          { timeout: 12000 },
        );
        row.resumed = await selected();
        const pause = page.getByRole("button", { name: "Jeda putar ulasan" });
        await pause.focus();
        await page.keyboard.press("Enter");
        const stopped = await selected();
        await page.evaluate(() => document.activeElement.blur());
        await page.waitForTimeout(7300);
        assert.equal(await selected(), stopped);
        row.explicitPause = true;
        await page.screenshot({ path: `${dir}/reviews.png` });
        // Warm-cache geometry and a fresh automatic transition after reload.
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.bringToFront();
        await page.waitForFunction(
          () =>
            document.querySelector('.plp-editorial-dots [aria-setsize="20"]') &&
            document.querySelector(".plp-champions-track")?.dataset.scrollDriven === "true",
        );
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(
          () =>
            new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
        await page.locator("#reviews").scrollIntoViewIfNeeded();
        await page.evaluate(() => document.activeElement.blur());
        await page.mouse.move(1, 1);
        await page.waitForFunction(() => {
          const card = document.querySelector(".plp-editorial-review")?.getBoundingClientRect();
          return (
            document.visibilityState === "visible" &&
            card &&
            card.bottom > 0 &&
            card.top < innerHeight &&
            document.querySelector(".plp-editorial-review-quotes")?.getAttribute("aria-live") ===
              "off"
          );
        });
        const warm = await selected();
        await page.waitForFunction(
          (before) =>
            document
              .querySelector(".plp-editorial-dots [aria-pressed=true]")
              ?.getAttribute("aria-posinset") !== before,
          warm,
          { timeout: 12000 },
        );
        row.warmAutoplay = true;
        assert.deepEqual(errors, []);
        row.status = "PASS";
      } catch (e) {
        row.status = "FAIL";
        row.failure = e.message;
        row.view = await page.evaluate(() => ({
          visible: document.visibilityState,
          card: document.querySelector(".plp-editorial-review")?.getBoundingClientRect().toJSON(),
          motionLive: document
            .querySelector(".plp-editorial-review-quotes")
            ?.getAttribute("aria-live"),
          focused: document.activeElement?.tagName,
        }));
        await page.screenshot({ path: `${dir}/failure.png` });
      }
      await context.close();
      results.push(row);
      await writeFile(`${out}/results.json`, JSON.stringify(results, null, 2));
      console.log(row.status, engine, width, row.failure ?? "");
    }
    // Reduced-motion manual slideshow and all requested responsive widths.
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
      serviceWorkers: authFile ? "block" : "allow",
    });
    const page = await context.newPage();
    await authorizePreview(context);
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.querySelector(".plp-editorial-dots button"));
    const reduced = { engine, reduced: true, widths: [] };
    for (const width of [375, 390, 430, 768, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
      await page.locator("#champions").scrollIntoViewIfNeeded();
      await page.getByRole("button", { name: /Kerja Bakti Turtle.*Season 3/ }).click();
      await page.waitForFunction(() =>
        document.querySelector("#champions [aria-pressed=true]")?.textContent.includes("Season 3"),
      );
      assert.equal(
        await page.locator(".plp-champions-track").getAttribute("data-scroll-driven"),
        "false",
      );
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
      );
      const contained = await page.locator(".plp-champions-artwork").evaluate((panel) => {
        const outer = panel.getBoundingClientRect(),
          media = panel.querySelector("img").getBoundingClientRect();
        return media.top >= outer.top - 1 && media.bottom <= outer.bottom + 1;
      });
      assert.ok(contained, `${width}px artwork stays inside the native panel`);
      reduced.widths.push(width);
    }
    await page.locator("#reviews").scrollIntoViewIfNeeded();
    const before = await page
      .locator(".plp-editorial-dots [aria-pressed=true]")
      .getAttribute("aria-posinset");
    await page.waitForTimeout(7300);
    assert.equal(
      await page.locator(".plp-editorial-dots [aria-pressed=true]").getAttribute("aria-posinset"),
      before,
    );
    reduced.status = "PASS";
    results.push(reduced);
    await context.close();
    await writeFile(`${out}/results.json`, JSON.stringify(results, null, 2));
    console.log("PASS", engine, "reduced all widths");
  } finally {
    await browser.close();
  }
}
assert.ok(
  results.every((r) => r.status === "PASS"),
  "all live checks pass",
);
