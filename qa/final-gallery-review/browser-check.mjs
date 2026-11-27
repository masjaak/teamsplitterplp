import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium, webkit, firefox } from "playwright";

const [
  engine = "chromium",
  base = "http://127.0.0.1:5186/qa/final-gallery-review/index.html",
  label = "local",
  authFile,
] = process.argv.slice(2).filter((v) => v !== "--layout-only");
const out = `qa/final-gallery-review/${label}-${engine}`;
await mkdir(out, { recursive: true });
const browser = await { chromium, webkit, firefox }[engine].launch(
  engine === "chromium"
    ? { executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" }
    : {},
);
const results = [];
const fixture = new URL(base).pathname.startsWith("/qa/");
async function authorize(context) {
  if (!authFile) return;
  const auth = JSON.parse(await readFile(authFile, "utf8"));
  assert.equal(new URL(auth.url).origin, new URL(base).origin);
  assert.ok((await context.request.get(auth.url, { timeout: 60000 })).ok());
  await context.route(`${new URL(base).origin}/manifest.webmanifest*`, async (route) => {
    const response = await context.request.get(route.request().url());
    await route.fulfill({ response });
  });
}
async function ready(page) {
  await page.goto(base, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => document.querySelector(".plp-editorial-dots button"), null, {
    timeout: 30000,
  });
  await page.evaluate(() => document.fonts.ready);
  if (!fixture)
    await page.waitForFunction(
      () =>
        document.querySelector(".plp-champions-track")?.dataset.scrollDriven === "true" ||
        matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
}
try {
  for (const width of process.argv.includes("--layout-only") ? [] : [390, 1440]) {
    const height = width < 768 ? 844 : 900;
    const dir = `${out}/${width}`;
    await mkdir(dir, { recursive: true });
    const context = await browser.newContext({
      viewport: { width, height },
      reducedMotion: "no-preference",
      serviceWorkers: authFile ? "block" : "allow",
      recordVideo: { dir, size: { width, height } },
    });
    const page = await context.newPage();
    await page.bringToFront();
    const row = { width, mode: "normal", errors: [] };
    page.on("pageerror", (error) => row.errors.push(error.message));
    try {
      await authorize(context);
      await ready(page);
      if (fixture) {
        await page.waitForFunction(
          () => document.querySelector(".plp-photo-track")?.dataset.scrollDriven === "true",
        );
        const gallery = page.locator("#gallery");
        const top = await gallery.evaluate((e) => e.getBoundingClientRect().top + scrollY);
        row.gallery = [];
        const move = async (p) => {
          const destination = top + p * 3 * height;
          const current = await page.evaluate(() => scrollY);
          const steps = Math.max(1, Math.ceil(Math.abs(destination - current) / 55));
          for (let i = 1; i <= steps; i++) {
            await page.evaluate(
              (y) => scrollTo(0, y),
              current + ((destination - current) * i) / steps,
            );
            await page.waitForTimeout(16);
          }
        };
        await move(-0.2);
        await page.screenshot({ path: `${dir}/gallery-entry.png` });
        for (const [p, expected] of [
          [0, 0],
          [0.2, 0],
          [0.4, 1],
          [0.6, 1],
          [0.75, 2],
          [0.98, 2],
          [1.15, 2],
          [0.98, 2],
          [0.75, 2],
          [0.4, 1],
          [0, 0],
        ]) {
          await move(p);
          await page.waitForTimeout(350);
          const state = await gallery.evaluate((e) => ({
            scrollY,
            physical:
              -e.querySelector(".plp-photo-track").getBoundingClientRect().top / (3 * innerHeight),
            active: [...e.querySelectorAll("button")].findIndex(
              (b) => b.getAttribute("aria-pressed") === "true",
            ),
            stage: e.querySelector(".plp-photo-stage").getBoundingClientRect().toJSON(),
            next: e.nextElementSibling.getBoundingClientRect().top,
          }));
          row.gallery.push({ p, ...state });
          assert.equal(state.active, expected);
          assert.ok(Math.abs(state.stage.height - height) < 2);
          if (p <= 1) {
            assert.ok(Math.abs(state.stage.top) < 2);
            assert.ok(state.next >= height - 2);
          } else assert.ok(state.stage.top < 0 && state.next < height);
          await page.screenshot({ path: `${dir}/gallery-${p}-${row.gallery.length}.png` });
        }
      } else {
        await page.locator("#gallery").scrollIntoViewIfNeeded();
        const empty = await page.locator("#gallery").evaluate((e) => ({
          pending: e.querySelectorAll('[data-photo-slot="pending"]').length,
          pinned: !!e.querySelector('[data-scroll-driven="true"]'),
          height: e.getBoundingClientRect().height,
          gap: e.nextElementSibling.getBoundingClientRect().top - e.getBoundingClientRect().bottom,
        }));
        assert.equal(empty.pending, 3);
        assert.equal(empty.pinned, false);
        assert.ok(Math.abs(empty.height - height) < 2 && Math.abs(empty.gap) < 2);
        row.gallery = empty;
        await page.screenshot({ path: `${dir}/gallery-empty.png` });
      }
      await page.locator("#reviews").scrollIntoViewIfNeeded();
      await page.mouse.move(width / 2, height / 2);
      await page.waitForFunction(() => {
        const r = document.querySelector(".plp-editorial-review").getBoundingClientRect();
        return (
          r.bottom > 0 &&
          r.top < innerHeight &&
          document.querySelector(".plp-editorial-review-quotes").getAttribute("aria-live") === "off"
        );
      });
      const selected = () =>
        page.locator(".plp-editorial-dots [aria-pressed=true]").getAttribute("aria-posinset");
      const next = async () => {
        const before = await selected();
        await page.waitForFunction(
          (value) =>
            document
              .querySelector(".plp-editorial-dots [aria-pressed=true]")
              ?.getAttribute("aria-posinset") !== value,
          before,
          { timeout: 11000 },
        );
        return await selected();
      };
      row.autoplay = [{ index: await selected(), time: Date.now() }];
      for (let i = 0; i < 4; i++) row.autoplay.push({ index: await next(), time: Date.now() });
      for (let i = 1; i < row.autoplay.length; i++)
        assert.equal(Number(row.autoplay[i].index), Number(row.autoplay[i - 1].index) + 1);
      await page.waitForTimeout(200);
      await page.screenshot({ path: `${dir}/reviews-four-auto.png` });
      await page.locator(".plp-editorial-dots button[aria-pressed=false]").last().click();
      row.manual = await selected();
      assert.equal(
        await page.locator(".plp-editorial-dots button:focus").count(),
        engine === "webkit" ? 0 : 1,
      );
      row.resumed = await next();
      assert.equal(Number(row.resumed), Number(row.manual) + 1);
      await page.locator(".plp-editorial-dots [aria-pressed=true]").focus();
      while ((await selected()) !== "1") await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowLeft");
      row.last = await selected();
      const total = await page
        .locator(".plp-editorial-dots [aria-pressed=true]")
        .getAttribute("aria-setsize");
      assert.equal(row.last, total);
      await page.getByRole("button", { name: "Jeda putar ulasan" }).focus();
      row.loop = await next();
      assert.equal(row.loop, "1");
      await page.keyboard.press("Enter");
      const stopped = await selected();
      await page.keyboard.press("Tab");
      await page.waitForTimeout(7400);
      assert.equal(await selected(), stopped);
      row.explicitPause = true;
      row.status = "PASS";
    } catch (error) {
      row.status = "FAIL";
      row.failure = error.message;
      await page.screenshot({ path: `${dir}/failure.png` });
    } finally {
      await context.close();
      results.push(row);
      await writeFile(`${out}/results.json`, JSON.stringify(results, null, 2));
      console.log(row.status, engine, width, row.failure ?? "");
    }
  }
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion,
      serviceWorkers: authFile ? "block" : "allow",
    });
    await authorize(context);
    const page = await context.newPage();
    const row = { mode: reducedMotion, widths: [] };
    try {
      await ready(page);
      for (const width of [375, 390, 430, 768, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
        await page.locator("#gallery").scrollIntoViewIfNeeded();
        await page.waitForTimeout(100);
        const layout = await page.locator("#gallery").evaluate((e) => {
          const stage = e.querySelector(".plp-photo-stage").getBoundingClientRect();
          const controls = e.querySelector(".plp-photo-selectors").getBoundingClientRect();
          const heading = e.querySelector("h2").getBoundingClientRect();
          return {
            fontSize: parseFloat(getComputedStyle(e.querySelector("h2")).fontSize),
            stage: stage.toJSON(),
            controls: controls.toJSON(),
            heading: heading.toJSON(),
            overflow: document.documentElement.scrollWidth > innerWidth,
            controlsInside:
              controls.left >= stage.left &&
              controls.right <= stage.right &&
              controls.bottom <= stage.bottom + 1 &&
              (controls.top >= heading.bottom || controls.left >= heading.right),
            pinned: e.querySelector(".plp-photo-track")?.dataset.scrollDriven === "true",
          };
        });
        row.widths.push({ width, ...layout });
        assert.equal(layout.overflow, false);
        assert.ok(
          Math.abs(
            layout.fontSize - (width < 768 ? 46 : Math.max(64, Math.min(80, width * 0.0556))),
          ) < 0.01,
        );
        assert.ok(layout.controlsInside);
        if (fixture) assert.equal(layout.pinned, reducedMotion === "no-preference");
        await page.screenshot({ path: `${out}/gallery-${reducedMotion}-${width}.png` });
      }
      if (reducedMotion === "reduce") {
        await page.locator("#reviews").scrollIntoViewIfNeeded();
        const initial = await page
          .locator(".plp-editorial-dots [aria-pressed=true]")
          .getAttribute("aria-posinset");
        await page.waitForTimeout(7400);
        assert.equal(
          await page
            .locator(".plp-editorial-dots [aria-pressed=true]")
            .getAttribute("aria-posinset"),
          initial,
        );
        await page.locator(".plp-editorial-dots button[aria-pressed=false]").last().click();
        assert.notEqual(
          await page
            .locator(".plp-editorial-dots [aria-pressed=true]")
            .getAttribute("aria-posinset"),
          initial,
        );
      }
      row.status = "PASS";
    } catch (error) {
      row.status = "FAIL";
      row.failure = error.message;
      await page.screenshot({ path: `${out}/layout-failure-${reducedMotion}.png` });
    }
    await context.close();
    results.push(row);
    await writeFile(`${out}/results.json`, JSON.stringify(results, null, 2));
    console.log(row.status, engine, reducedMotion, row.failure ?? "");
  }
} finally {
  await browser.close();
}
assert.ok(
  results.every((row) => row.status === "PASS"),
  "all browser checks pass",
);
