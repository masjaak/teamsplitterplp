import assert from "node:assert/strict";
import { chromium, webkit, firefox } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
const output = new URL(process.env.QA_OUTPUT ?? "./browser-r3/", import.meta.url).pathname;
await mkdir(output, { recursive: true });
const results = [];
for (const [engine, driver] of Object.entries({ chromium, webkit, firefox }).filter(
  ([name]) => !process.env.QA_ENGINE || name === process.env.QA_ENGINE,
)) {
  const browser = await driver.launch({
    headless: false,
    ...(engine === "chromium"
      ? { executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" }
      : {}),
  });
  try {
    for (const width of process.env.QA_WIDTHS
      ? process.env.QA_WIDTHS.split(",").map(Number)
      : [375, 390, 430, 768, 1280, 1440, 1920]) {
      for (const reducedMotion of process.env.QA_MODES
        ? process.env.QA_MODES.split(",")
        : ["no-preference", "reduce"]) {
        const height = width < 768 ? 844 : 900;
        const movie = [390, 1440].includes(width) && reducedMotion === "no-preference";
        const dir = `${output}/${engine}-${width}-${reducedMotion}`;
        await mkdir(dir, { recursive: true });
        const context = await browser.newContext({
          viewport: { width, height },
          reducedMotion,
          ...(movie ? { recordVideo: { dir, size: { width, height } } } : {}),
        });
        const page = await context.newPage();
        await page.bringToFront();
        const errors = [];
        page.on("pageerror", (e) => errors.push(e.message));
        const row = { engine, width, reducedMotion, errors, sequences: {} };
        try {
          await page.goto("http://127.0.0.1:5183/qa/issue-21/index.html", {
            waitUntil: "networkidle",
          });
          await page.evaluate(() => document.fonts.ready);
          if (reducedMotion === "no-preference")
            await page.waitForFunction(
              () =>
                document.querySelector(".plp-photo-track")?.dataset.scrollDriven === "true" &&
                document.querySelector(".plp-champions-track")?.dataset.scrollDriven === "true",
            );
          assert.equal(
            await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
            false,
            "horizontal overflow",
          );
          for (const [id, stage, selector] of [
            ["gallery", ".plp-photo-stage", ".plp-photo-selectors button"],
            ["champions", ".plp-champions-stage", ".plp-champions-selectors button"],
          ]) {
            const sequence = [];
            for (const p of [0, 0.4, 0.75, 0.99, 1.1, 0.75, 0.4, 0]) {
              row.current = { id, p };
              await page.evaluate(
                ({ id, p }) => {
                  const e = document.getElementById(id);
                  scrollTo({
                    top: e.getBoundingClientRect().top + scrollY + p * 3 * innerHeight,
                    behavior: "instant",
                  });
                },
                { id, p },
              );
              if (reducedMotion === "no-preference")
                await page.waitForFunction(
                  ({ id, selector, p }) =>
                    [...document.querySelectorAll(`#${id} ${selector}`)].findIndex(
                      (b) => b.getAttribute("aria-pressed") === "true",
                    ) === Math.min(2, Math.floor(Math.min(1, p) * 3)),
                  { id, selector, p },
                  { timeout: 3000 },
                );
              await page.waitForTimeout(350);
              const read = await page.locator(`#${id}`).evaluate(
                (e, { stage, selector }) => ({
                  height: e.querySelector(stage).getBoundingClientRect().height,
                  top: e.querySelector(stage).getBoundingClientRect().top,
                  selected: [...e.querySelectorAll(selector)].findIndex(
                    (b) => b.getAttribute("aria-pressed") === "true",
                  ),
                }),
                { stage, selector },
              );
              assert.ok(Math.abs(read.height - height) < 2, `${id} full viewport`);
              if (reducedMotion === "no-preference") {
                assert.equal(
                  read.selected,
                  Math.min(2, Math.floor(Math.min(1, p) * 3)),
                  `${id} p=${p} order`,
                );
                if (p <= 1) assert.ok(Math.abs(read.top) < 2, `${id} stays pinned`);
                else assert.ok(read.top < 0, `${id} releases`);
              }
              sequence.push({ p, ...read });
              if (movie && [0, 0.4, 0.75, 0.99, 1.1].includes(p))
                await page.screenshot({ path: `${dir}/${id}-${p}.png` });
            }
            row.sequences[id] = sequence;
            if (reducedMotion === "reduce") {
              await page.locator(`#${id} ${selector}`).nth(2).click();
              await page.waitForFunction(
                ({ id, selector }) =>
                  document
                    .querySelectorAll(`#${id} ${selector}`)[2]
                    ?.getAttribute("aria-pressed") === "true",
                { id, selector },
              );
              assert.equal(
                await page.locator(`#${id} ${selector}`).nth(2).getAttribute("aria-pressed"),
                "true",
              );
            }
          }
          await page.waitForFunction(() =>
            [...document.querySelectorAll("#champions img")].every(
              (e) => e.complete && e.naturalWidth > 0,
            ),
          );
          const images = await page
            .locator("#champions img")
            .evaluateAll((es) =>
              es.map((e) => ({ src: e.currentSrc, loaded: e.complete && e.naturalWidth > 0 })),
            );
          assert.ok(
            images.every((e) => e.loaded),
            "champion artwork loaded",
          );
          const containment = await page.locator(".plp-champions-artwork").evaluate((panel) => {
            const outer = panel.getBoundingClientRect(),
              image = panel.querySelector("img").getBoundingClientRect();
            return (
              image.top >= outer.top - 1 &&
              image.bottom <= outer.bottom + 1 &&
              image.left >= outer.left - 1 &&
              image.right <= outer.right + 1
            );
          });
          assert.ok(containment, "champion artwork stays inside its panel");
          row.images = images;
          if (movie) {
            await page.locator("#reviews").scrollIntoViewIfNeeded();
            await page.mouse.move(1, 1);
            const current = () =>
              page.locator(".plp-editorial-dots [aria-pressed=true]").getAttribute("aria-posinset");
            row.autoplay = [await current()];
            for (let i = 0; i < 3; i++) {
              const previous = await current();
              await page.waitForFunction(
                (previous) =>
                  document
                    .querySelector(".plp-editorial-dots [aria-pressed=true]")
                    ?.getAttribute("aria-posinset") !== previous,
                previous,
                { timeout: 10000 },
              );
              row.autoplay.push(await current());
              await page.waitForTimeout(220);
            }
            const selected = page.locator(".plp-editorial-dots [aria-pressed=true]");
            await selected.focus();
            await page.keyboard.press("ArrowRight");
            const manual = await current();
            await page.keyboard.press("Tab");
            await page.evaluate(() => document.activeElement.blur());
            await page.mouse.move(1, 1);
            await page.waitForFunction(
              (previous) =>
                document
                  .querySelector(".plp-editorial-dots [aria-pressed=true]")
                  ?.getAttribute("aria-posinset") !== previous,
              manual,
              { timeout: 10000 },
            );
            row.manual = { selected: manual, resumed: await current() };
            await page.screenshot({ path: `${dir}/reviews.png` });
            const pause = page.getByRole("button", { name: "Jeda putar ulasan" });
            await pause.focus();
            await page.keyboard.press("Enter");
            const stopped = await current();
            await page.evaluate(() => document.activeElement.blur());
            await page.waitForTimeout(7300);
            assert.equal(await current(), stopped, "explicit stop persists");
          }
          assert.deepEqual(errors, []);
          row.status = "PASS";
        } catch (e) {
          row.status = "FAIL";
          row.failure = e.message;
          row.diagnostic = await page.evaluate(() => ({
            visibility: document.visibilityState,
            scrollY,
            innerHeight,
            sections: [...document.querySelectorAll("#gallery,#champions")].map((e) => ({
              id: e.id,
              track: e.querySelector("[data-scroll-driven]").getBoundingClientRect().toJSON(),
              enhanced: e.querySelector("[data-scroll-driven]").dataset.scrollDriven,
              selected: [...e.querySelectorAll("button")].map((b) =>
                b.getAttribute("aria-pressed"),
              ),
            })),
          }));
          await page.screenshot({ path: `${dir}/failure.png` });
        }
        await context.close();
        results.push(row);
        await writeFile(`${output}/results.json`, JSON.stringify(results, null, 2));
        console.log(row.status, engine, width, reducedMotion, row.failure ?? "");
      }
    }
  } finally {
    await browser.close();
  }
}
assert.ok(
  results.every((r) => r.status === "PASS"),
  "all browser rows pass",
);
