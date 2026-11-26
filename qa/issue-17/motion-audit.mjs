import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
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
if (process.env.PLP_QA_PREVIEW_AUTH_FILE) {
  const { url } = JSON.parse(await readFile(process.env.PLP_QA_PREVIEW_AUTH_FILE, "utf8"));
  assert.equal(new URL(url).origin, new URL(baseURL).origin, "Preview grant is scoped to this origin");
  assert.ok(new URL(baseURL).hostname.endsWith(".vercel.app"));
  const authorization = await context.request.get(url, { maxRedirects: 0 });
  assert.ok(authorization.status() < 400, "Preview authorization succeeded");
  assert.ok((await context.cookies()).length > 0, "Preview cookie is available without warming browser assets");
}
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
let page = await context.newPage();
let errors = [], consoleErrors = [], requests = [];
const states = [];
let warmupDiagnostics;
function observe(target, errorList, consoleList, requestList) {
  target.on("pageerror", error => errorList.push(error.message));
  target.on("console", message => { if (message.type() === "error") consoleList.push(message.text()); });
  target.on("response", response => {
    const url = new URL(response.url());
    requestList.push({ url: url.origin + url.pathname, status: response.status() });
  });
  target.on("requestfailed", request => requestList.push({ url: new URL(request.url()).pathname, failure: request.failure()?.errorText }));
}
observe(page, errors, consoleErrors, requests);
async function state(label) {
  const value = await page.evaluate(() => {
    const hero = document.querySelector("#home"), world = document.querySelector(".plp-hall-world");
    return { scrollY, viewport: [innerWidth, innerHeight], heroHeight: hero.offsetHeight,
      scene: hero.dataset.sceneState, webgl: world?.dataset.webgl, fallbackReason: world?.dataset.fallbackReason,
      canvases: world?.querySelectorAll("canvas").length,
      posterOpacity: world?.querySelector(".scene-fallback") ? getComputedStyle(world.querySelector(".scene-fallback")).opacity : null,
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
    await page.waitForLoadState("networkidle");
    warmupDiagnostics = { errors, consoleErrors, requests };
    const warmupPage = page;
    errors = []; consoleErrors = []; requests = [];
    page = await context.newPage();
    observe(page, errors, consoleErrors, requests);
    await page.goto(baseURL, { waitUntil: "domcontentloaded" });
    await warmupPage.close();
  }
  await state("initial");
  if (scenario === "delayed") {
    await page.mouse.wheel(0, viewport.height * 2.6);
    await page.waitForTimeout(1000);
    await state("fast-scroll-loading");
  }
  await page.waitForFunction(() => ["ready", "fallback", "reduced"].includes(document.querySelector("#home")?.dataset.sceneState), undefined, { timeout: 60_000 });
  if (scenario === "motion-toggle") {
    await state("before-preference-change");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForFunction(() => document.querySelector("#home")?.dataset.sceneState === "reduced");
    await page.waitForFunction(() => Number(getComputedStyle(document.querySelector(".plp-hall-world .scene-fallback")).opacity) > 0.99);
    await state("reduced-preference");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.waitForFunction(() => document.querySelector("#home")?.dataset.sceneState === "ready" && document.querySelectorAll(".plp-hall-world canvas").length === 1, undefined, { timeout: 20_000 });
    await state("restored-preference");
    assert.equal(states.find(s => s.label === "reduced-preference").canvases, 0);
    assert.equal(Number(states.find(s => s.label === "reduced-preference").posterOpacity), 1);
  }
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
  for (const [label, fraction] of [["partial", 0.3], ["expanded", 0.6], ["hold", 0.82], ["portal", 0.95], ["reverse", 0.6]]) {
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
        assert.notDeepEqual(states.find(s => s.label === "expanded").hall.diagnostics.camera, hold.hall.diagnostics.camera);
        assert.notEqual(states.find(s => s.label === "expanded").hall.diagnostics.trophy.scale, hold.hall.diagnostics.trophy.scale);
        assert.ok(hold.hall.timings.assetsStart <= hold.hall.timings.rendererStart);
      }
    }
    const protectedManifestFailure = new URL(baseURL).hostname.endsWith(".vercel.app") &&
      requests.some(r => r.url.includes("/manifest.webmanifest") && r.failure) &&
      errors.some(message => message.includes("/manifest.webmanifest"));
    const applicationErrors = errors.filter(message => !(protectedManifestFailure &&
      (message === "TypeError: Load failed" || message.includes("/manifest.webmanifest"))));
    assert.equal(applicationErrors.length, 0, "no uncaught application errors");
    const unexpectedConsoleErrors = consoleErrors.filter(message =>
      !(scenario === "failure" && /503/.test(message)) &&
      !(new URL(baseURL).hostname.endsWith(".vercel.app") && /vercel\.live/.test(message)) &&
      !(protectedManifestFailure && message.includes("FetchEvent.respondWith received an error: TypeError: Load failed")));
    assert.deepEqual(unexpectedConsoleErrors, [], "no application or WebGL console errors");
  }
} finally {
  const audit = await page.evaluate(() => ({ ...window.__hallAudit, reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
    resources: performance.getEntriesByType("resource").filter(e => /plp-hall|team-logos/.test(e.name)).map(e => ({ path: new URL(e.name).pathname, start: e.startTime, duration: e.duration, bytes: e.transferSize })) }));
  const platformLimitations = new URL(baseURL).hostname.endsWith(".vercel.app") && requests.some(r => r.url.includes("/manifest.webmanifest") && r.failure)
    ? ["Protected Preview anonymous manifest fetch failed; authenticated Preview and public Production return 200. All original errors retained."] : [];
  await writeFile(resolve(output, "audit.json"), JSON.stringify({ baseURL, engine, scenario, viewport, states, audit, requests, errors, consoleErrors, platformLimitations, warmupDiagnostics }, null, 2));
  await context.close();
  await browser.close();
  console.log(JSON.stringify({ engine, scenario, states, errors, failed: requests.filter(r => r.failure || r.status >= 400), output }, null, 2));
}
