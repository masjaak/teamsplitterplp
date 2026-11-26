import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const phase = process.argv[2];
assert.ok(["prime", "verify"].includes(phase));
const output = resolve("qa/issue-17/production-matrix/upgrade");
await mkdir(output, { recursive: true });
const context = await chromium.launchPersistentContext("/private/tmp/plp-issue17-warm-upgrade-profile", {
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: false,
  viewport: { width: 1440, height: 900 }, reducedMotion: phase === "prime" ? "reduce" : "no-preference",
  ...(phase === "verify" ? { recordVideo: { dir: output, size: { width: 1440, height: 900 } } } : {}),
});
try {
  const page = context.pages()[0];
  await page.goto("https://pakloginpak.web.id/", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  if (phase === "prime") {
    await page.evaluate(async () => {
      await Promise.all(["hero-3d.mjs", "hero-assets.mjs"].map(name => fetch("/assets/plp-hall/runtime/" + name).then(r => r.text())));
    });
    await page.waitForFunction(async () => Boolean(await caches.match("/assets/plp-hall/runtime/hero-3d.mjs")));
    const old = await page.evaluate(async () => (await caches.match("/assets/plp-hall/runtime/hero-3d.mjs")).text());
    assert.equal(old.includes("host.__plpHall"), false, "the pre-release runtime is genuinely cached");
    await writeFile(resolve(output, "prime.json"), JSON.stringify({ phase, oldRuntimeCached: true }, null, 2));
    console.log("PASS: actual pre-release service-worker runtime cache is primed");
  } else {
    await page.waitForFunction(() => document.querySelector(".plp-hall-world")?.dataset.webgl === "ready", undefined, { timeout: 60_000 });
    await page.evaluate(() => scrollTo({ top: (document.querySelector("#home").offsetHeight - innerHeight) * 0.82 / 0.9, behavior: "instant" }));
    await page.waitForFunction(() => document.querySelector(".plp-hall-world")?.__plpHall?.diagnostics?.progress > 0.8);
    const result = await page.evaluate(() => ({
      scene: document.querySelector("#home").dataset.sceneState,
      models: document.querySelector(".plp-hall-world").__plpHall.diagnostics.models,
      portal: document.querySelector(".plp-hall-portal-content").dataset.portalProgress,
      versionedRuntime: performance.getEntriesByType("resource").some(e => e.name.includes("hero-3d.mjs?v=motion-17")),
    }));
    assert.equal(result.scene, "ready");
    assert.equal(result.portal, "0.0000");
    assert.equal(result.versionedRuntime, true);
    assert.deepEqual(result.models, ["hall", "trophy", "flag"]);
    await page.screenshot({ path: resolve(output, "warm-upgrade-full-hall.png") });
    await writeFile(resolve(output, "verified.json"), JSON.stringify(result, null, 2));
    console.log("PASS: existing pre-release worker cache loads the new interactive runtime and full Hall hold");
  }
} finally { await context.close(); }
