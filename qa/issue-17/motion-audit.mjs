import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, firefox, webkit } from "playwright";

const baseURL = process.argv[2] ?? "https://pakloginpak.web.id/";
const engine = process.argv[3] ?? "chromium";
const scenario = process.argv[4] ?? "cold";
const verify = process.argv.includes("--verify");
const output = resolve(process.argv[5] ?? `qa/issue-17/baseline/${engine}-${scenario}`);
await mkdir(output, { recursive: true });
const browser = await ({ chromium, firefox, webkit })[engine].launch({
  headless: false,
  ...(engine === "chromium" ? { executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" } : {}),
});
const viewport = scenario === "mobile" ? { width: 390, height: 844 }
  : { width: 1440, height: scenario === "short" ? 600 : 900 };
const context = await browser.newContext({
  viewport, reducedMotion: scenario === "reduced" ? "reduce" : "no-preference",
  ...(scenario === "mobile" ? { hasTouch: true, isMobile: engine !== "firefox" } : {}),
  recordVideo: { dir: output, size: viewport },
});
if (scenario === "delayed") {
  await context.route("**/models/*.glb", async route => {
    await new Promise(resolve => setTimeout(resolve, 15_000));
    await route.continue().catch(() => {});
  });
}
if (scenario === "failure") await context.route("**/models/*hall*.glb", route => route.fulfill({ status: 503, body: "QA ONLY · unavailable model" }));
await context.addInitScript(() => {
  const probe = window.__hallAudit = { contexts: [], draws: 0, shaders: [], images: [], samples: [] };
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(type, ...args) {
    const gl = getContext.call(this, type, ...args);
    if (type.includes("webgl")) {
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      probe.contexts.push({ type, available: !!gl, at: performance.now(), renderer: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) });
      this.addEventListener("webglcontextlost", () => probe.contexts.push({ lost: true, at: performance.now() }));
    }
    return gl;
  };
  for (const prototype of [window.WebGLRenderingContext?.prototype, window.WebGL2RenderingContext?.prototype]) {
    if (!prototype) continue;
    for (const name of ["drawElements", "drawArrays", "compileShader", "linkProgram"]) {
      const original = prototype[name];
      prototype[name] = function(...args) {
        if (name.startsWith("draw")) probe.draws++;
        else probe.shaders.push({ name, at: performance.now() });
        return original.apply(this, args);
      };
    }
  }
  const bitmap = window.createImageBitmap;
  if (bitmap) window.createImageBitmap = async function(...args) {
    const start = performance.now();
    const result = await bitmap.apply(this, args);
    probe.images.push({ start, end: performance.now(), width: result.width, height: result.height });
    return result;
  };
  setInterval(() => {
    const hero = document.querySelector("#home");
    const world = document.querySelector(".plp-hall-world");
    const track = document.querySelector(".portal-track");
    const community = document.querySelector(".plp-hall-portal-content");
    if (hero) probe.samples.push({ at: performance.now(), scrollY, heroHeight: hero.offsetHeight,
      reserved: track?.dataset.reserved, enabled: track?.dataset.enabled,
      scene: hero.dataset.sceneState, webgl: world?.dataset.webgl,
      fallbackReason: world?.dataset.fallbackReason, portal: community?.dataset.portalProgress,
      draws: probe.draws, canvas: world?.querySelectorAll("canvas").length });
  }, 100);
});
const page = await context.newPage();
const errors = [], requests = [], states = [];
page.on("pageerror", error => errors.push(error.message));
page.on("response", response => {
  const url = new URL(response.url());
  requests.push({ url: url.origin + url.pathname, status: response.status() });
});
page.on("requestfailed", request => requests.push({ url: new URL(request.url()).pathname, failure: request.failure()?.errorText }));
async function state(label) {
  const value = await page.evaluate(() => {
    const hero = document.querySelector("#home"), world = document.querySelector(".plp-hall-world");
    return { scrollY, viewport: [innerWidth, innerHeight], heroHeight: hero.offsetHeight,
      scene: hero.dataset.sceneState, webgl: world?.dataset.webgl, fallbackReason: world?.dataset.fallbackReason,
      portal: document.querySelector(".plp-hall-portal-content")?.dataset.portalProgress,
      hall: world?.__plpHall, draws: window.__hallAudit.draws };
  });
  assert.ok(value.heroHeight > 0);
  states.push({ label, ...value });
  await page.screenshot({ path: resolve(output, `${label}.png`) });
}
try {
  await page.goto(baseURL, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.locator("#home").waitFor();
  if (scenario === "warm") {
    await page.waitForFunction(() => ["ready", "fallback"].includes(document.querySelector(".plp-hall-world")?.dataset.webgl), undefined, { timeout: 60_000 });
    await page.reload({ waitUntil: "domcontentloaded" });
  }
  await state("initial");
  if (scenario === "delayed") {
    await page.mouse.wheel(0, viewport.height * 2.6);
    await page.waitForTimeout(1000);
    await state("fast-scroll-loading");
  }
  await page.waitForFunction(() => ["ready", "fallback", "reduced"].includes(document.querySelector("#home")?.dataset.sceneState), undefined, { timeout: 60_000 });
  await state("initialized");
  if (scenario === "slow") {
    for (let step = 0; step < 24; step++) {
      await page.mouse.wheel(0, viewport.height / 12);
      await page.waitForTimeout(120);
    }
  }
  if (scenario === "mobile" && engine === "chromium") {
    const session = await context.newCDPSession(page);
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 195, y: 700 }] });
    for (let y = 650; y >= 200; y -= 50) {
      await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 195, y }] });
      await page.waitForTimeout(40);
    }
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    assert.ok(await page.evaluate(() => scrollY > 0), "native touch swipe moves the viewport");
  }
  for (const [label, fraction] of [["expanded", 0.6], ["hold", 0.82], ["portal", 0.95], ["reverse", 0.6]]) {
    await page.evaluate(p => {
      const hero = document.querySelector("#home"), height = innerHeight;
      const pinned = hero.offsetHeight - height;
      scrollTo({ top: hero.getBoundingClientRect().top + scrollY + (p <= 0.9 ? p / 0.9 * pinned : pinned + (p - 0.9) / 0.1 * height), behavior: "instant" });
    }, fraction);
    if (verify && !["reduced", "failure"].includes(scenario)) {
      await page.waitForFunction(p => Math.abs((document.querySelector(".plp-hall-world")?.__plpHall?.diagnostics?.progress ?? -1) - Math.min(p, 0.9)) < 0.01, fraction, { timeout: 15_000 });
    } else await page.waitForTimeout(650);
    if (verify && label === "hold" && !["reduced", "failure"].includes(scenario)) {
      await page.waitForFunction(() => document.querySelector(".plp-hall-world")?.__plpHall?.diagnostics?.teamDisplay?.transitions > 0, undefined, { timeout: 15_000 });
    }
    await state(label);
  }
  if (verify) {
    const initialized = states.find(s => s.label === "initialized");
    if (scenario === "reduced") assert.equal(initialized.scene, "reduced");
    else {
      assert.equal(initialized.heroHeight, states[0].heroHeight, "loading and recovery preserve scene geometry");
      if (scenario === "failure") {
        assert.equal(initialized.scene, "fallback");
        assert.match(initialized.fallbackReason, /Model unavailable/);
      } else {
        assert.equal(initialized.scene, "ready");
        const hold = states.find(s => s.label === "hold");
        assert.equal(hold.portal, "0.0000", "Scene 3 must not overlap the full Hall hold");
        assert.equal(states.find(s => s.label === "expanded").portal, "0.0000");
        assert.equal(states.find(s => s.label === "reverse").portal, "0.0000");
        assert.ok(Number(states.find(s => s.label === "portal").portal) > 0);
        assert.deepEqual(hold.hall.diagnostics.models, ["hall", "trophy", "flag"]);
        assert.ok(hold.hall.diagnostics.flagCount > 0);
        assert.ok(hold.hall.diagnostics.trophy.scale > 0);
        assert.ok(hold.hall.diagnostics.ringLight.intensity > 0);
        assert.ok(hold.hall.diagnostics.triangles > 0);
        assert.ok(hold.hall.diagnostics.teamDisplay.transitions > 0);
        assert.ok(hold.hall.timings.assetsStart <= hold.hall.timings.rendererStart);
      }
    }
    assert.equal(errors.length, 0, "no uncaught application errors");
  }
} finally {
  const audit = await page.evaluate(() => ({ ...window.__hallAudit, reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
    resources: performance.getEntriesByType("resource").filter(e => /plp-hall|team-logos/.test(e.name)).map(e => ({ path: new URL(e.name).pathname, start: e.startTime, duration: e.duration, bytes: e.transferSize })) }));
  await writeFile(resolve(output, "audit.json"), JSON.stringify({ baseURL, engine, scenario, viewport, states, audit, requests, errors }, null, 2));
  await context.close();
  await browser.close();
  console.log(JSON.stringify({ engine, scenario, states, errors, failed: requests.filter(r => r.failure || r.status >= 400), output }, null, 2));
}
