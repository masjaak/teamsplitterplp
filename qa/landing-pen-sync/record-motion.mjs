import { chromium } from "playwright";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";

const landingUrl = process.argv[2] ?? "http://127.0.0.1:5180/";
const galleryUrl =
  process.argv[3] ?? "http://127.0.0.1:5183/qa/landing-pen-sync/gallery-motion-qa.html";
const output = resolve(process.argv[4] ?? "qa/landing-pen-sync/final/recordings");
const reviewUrl =
  process.argv.find((arg, index) => index > 4 && arg.startsWith("http")) ??
  "http://127.0.0.1:5183/qa/landing-pen-sync/reviews-motion-qa.html";
await mkdir(output, { recursive: true });

function percentile(values, fraction) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return Number(sorted[Math.floor((sorted.length - 1) * fraction)].toFixed(2));
}

async function moveTo(page, target) {
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: "smooth" }), target);
  await page.waitForTimeout(750);
  const actual = await page.evaluate(() => window.scrollY);
  if (Math.abs(actual - target) > 2) {
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), target);
    await page.waitForTimeout(300);
  }
  return page.evaluate(() => window.scrollY);
}

async function waitForScroll(page, y) {
  await moveTo(page, y);
}

async function recordLanding(name, width, height, mobile) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    isMobile: mobile,
    hasTouch: mobile,
    recordVideo: { dir: output, size: { width, height } },
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", () => errors.push("pageerror"));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push("console-error");
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    performance.setResourceTimingBufferSize(1000);
    const stats = {
      drawCalls: 0,
      triangles: 0,
      frameDrawCalls: 0,
      frameTriangles: 0,
      maxDrawCallsPerFrame: 0,
      maxTrianglesPerFrame: 0,
      frameIntervals: [],
      previousFrame: 0,
    };
    Object.defineProperty(window, "__plpQaGpu", { value: stats });
    const nativeRequestAnimationFrame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) =>
      nativeRequestAnimationFrame((time) => {
        if (stats.previousFrame && time !== stats.previousFrame) {
          stats.frameIntervals.push(time - stats.previousFrame);
          stats.maxDrawCallsPerFrame = Math.max(stats.maxDrawCallsPerFrame, stats.frameDrawCalls);
          stats.maxTrianglesPerFrame = Math.max(stats.maxTrianglesPerFrame, stats.frameTriangles);
          stats.frameDrawCalls = 0;
          stats.frameTriangles = 0;
        }
        stats.previousFrame = time;
        callback(time);
      });
    const prototype =
      window.WebGL2RenderingContext?.prototype ?? window.WebGLRenderingContext?.prototype;
    const drawElements = prototype?.drawElements;
    if (prototype && drawElements) {
      prototype.drawElements = function (mode, count, type, offset) {
        stats.drawCalls += 1;
        stats.frameDrawCalls += 1;
        if (mode === 4) stats.triangles += Math.floor(count / 3);
        else if (mode === 5 || mode === 6) stats.triangles += Math.max(0, count - 2);
        if (mode === 4) stats.frameTriangles += Math.floor(count / 3);
        else if (mode === 5 || mode === 6) stats.frameTriangles += Math.max(0, count - 2);
        return drawElements.call(this, mode, count, type, offset);
      };
    }
  });
  const session = await context.newCDPSession(page);
  await session.send("Performance.enable");
  const beforeMetrics = await session.send("Performance.getMetrics");

  await page.goto(landingUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForSelector("#home .plp-hall-world", { timeout: 20000 });
  await page.waitForFunction(
    () =>
      ["ready", "fallback"].includes(
        document.querySelector(".plp-hall-world")?.dataset.webgl ?? "",
      ),
    undefined,
    { timeout: 30000 },
  );
  const sceneReady = await page.evaluate(() => ({
    webgl: document.querySelector(".plp-hall-world")?.dataset.webgl,
    canvases: document.querySelectorAll(".plp-hall-world canvas").length,
  }));
  if (sceneReady.webgl !== "ready" || sceneReady.canvases !== 1) {
    throw new Error(`Expected one live Hall WebGL canvas; received ${JSON.stringify(sceneReady)}`);
  }

  const states = [];
  const saveHero = async (label, progress) => {
    const target = await page.evaluate((p) => {
      const hero = document.querySelector("#home");
      const pinned = hero.offsetHeight - innerHeight;
      const top = hero.getBoundingClientRect().top + scrollY;
      const delta = p <= 0.9 ? (p / 0.9) * pinned : pinned + ((p - 0.9) / 0.1) * innerHeight;
      return top + delta;
    }, progress);
    await moveTo(page, target);
    await page.waitForTimeout(300);
    const current = await page.evaluate(() => ({
      webgl: document.querySelector(".plp-hall-world")?.dataset.webgl,
      canvases: document.querySelectorAll(".plp-hall-world canvas").length,
      sceneState: document.querySelector("#home")?.dataset.sceneState,
      portal: document.querySelector(".plp-hall-portal-content")?.dataset.portalProgress,
    }));
    states.push({ label, progress, ...current });
    console.log(`${name}: ${label}`);
  };
  for (const [label, progress] of [
    ["hero-initial", 0],
    ["hero-intro-end", 0.15],
    ["hall-expansion", 0.3],
    ["hall-full-stage", 0.6],
    ["hall-hold", 0.82],
    ["hall-portal", 0.95],
    ["hall-reverse", 0.6],
  ]) {
    await saveHero(label, progress);
  }

  const activity = await page.evaluate(() => {
    const section = document.querySelector("#mabar");
    const track = section?.querySelector(".plp-activity-track");
    return {
      top: track ? track.getBoundingClientRect().top + scrollY : null,
      travel: Number.parseFloat(section?.style.getPropertyValue("--activity-travel") ?? "0"),
      cards: section?.querySelectorAll(".plp-editorial-activity-card").length ?? 0,
      enhanced: section?.dataset.enhanced,
    };
  });
  if (activity.top !== null) {
    for (const [label, fraction] of [
      ["activity-start", 0],
      ["activity-mid", 0.5],
      ["activity-end", 1],
    ]) {
      await waitForScroll(page, Math.max(0, activity.top - 80 + activity.travel * fraction));
      states.push({ label, activity: true, fraction });
      console.log(`${name}: ${label}`);
    }
  }

  for (const [label, selector] of [
    ["gallery", "#gallery"],
    ["champions", ".plp-champions-section"],
    ["reviews", "#reviews"],
  ]) {
    await page.locator(selector).scrollIntoViewIfNeeded();
    const getState = async () =>
      page.evaluate((query) => {
        const section = document.querySelector(query);
        return {
          empty: section?.getAttribute("data-empty") === "true",
          quote:
            section?.querySelector(".plp-editorial-review blockquote")?.textContent?.trim() ?? null,
          selected:
            section
              ?.querySelector(".plp-editorial-dots [aria-pressed='true']")
              ?.getAttribute("aria-label") ?? null,
          publishedReviewControls:
            section?.querySelectorAll(".plp-editorial-dots button").length ?? 0,
        };
      }, selector);
    const before = label === "reviews" ? await getState() : null;
    await page.waitForTimeout(label === "reviews" ? 7600 : 400);
    const state = await getState();
    states.push({
      label,
      ...state,
      quoteBefore: before?.quote,
      autoAdvanced: before?.quote && state.quote ? before.quote !== state.quote : false,
    });
    console.log(`${name}: ${label}`);
  }

  const closingTop = await page.evaluate(() => {
    const section = document.querySelector(".plp-closing");
    return section.getBoundingClientRect().top + scrollY;
  });
  for (const [label, progress] of [
    ["closing-C0", 0.05],
    ["closing-C1", 0.2],
    ["closing-C2", 0.5],
    ["closing-C3", 0.7],
    ["closing-C4", 0.85],
    ["closing-C5", 0.96],
    ["closing-reverse-C2", 0.5],
  ]) {
    await waitForScroll(page, closingTop + progress * height * 1.6);
    const state = await page.evaluate(
      () => document.querySelector(".plp-closing")?.dataset.motionState,
    );
    states.push({ label, progress, state });
    console.log(`${name}: ${label}`);
  }
  await page.locator(".plp-public-footer").scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  console.log(`${name}: footer`);

  const performanceData = await page.evaluate(async () => {
    const canvas = document.querySelector(".plp-hall-world canvas");
    const gl = canvas?.getContext("webgl2");
    const gpu = window.__plpQaGpu;
    const frameIntervals = gpu?.frameIntervals ?? [];
    const percentile = (values, fraction) => {
      if (!values.length) return null;
      const sorted = [...values].sort((a, b) => a - b);
      return Number(sorted[Math.floor((sorted.length - 1) * fraction)].toFixed(2));
    };
    return {
      webgl2: Boolean(gl),
      maxTextureSize: gl?.getParameter(gl.MAX_TEXTURE_SIZE) ?? null,
      drawCalls: gpu?.drawCalls ?? 0,
      estimatedTriangles: gpu?.triangles ?? 0,
      maxDrawCallsPerFrame: gpu?.maxDrawCallsPerFrame ?? 0,
      maxTrianglesPerFrame: gpu?.maxTrianglesPerFrame ?? 0,
      frameCount: frameIntervals.length,
      frameMsP50: percentile(frameIntervals, 0.5),
      frameMsP95: percentile(frameIntervals, 0.95),
      framesOver33ms: frameIntervals.filter((value) => value > 33).length,
      resources: performance
        .getEntriesByType("resource")
        .filter((entry) =>
          /\.glb(?:\?|$)|\.(?:webp|png|woff2?)(?:\?|$)|\/assets\/plp-hall\//i.test(entry.name),
        )
        .map((entry) => ({
          path: new URL(entry.name).pathname,
          transferSize: entry.transferSize,
          decodedBodySize: entry.decodedBodySize,
          durationMs: Number(entry.duration.toFixed(2)),
        })),
    };
  });
  const afterMetrics = await session.send("Performance.getMetrics");
  const metricMap = (metrics) =>
    Object.fromEntries(metrics.metrics.map((item) => [item.name, item.value]));
  const before = metricMap(beforeMetrics);
  const after = metricMap(afterMetrics);
  const mainThread = {};
  for (const key of [
    "TaskDuration",
    "ScriptDuration",
    "LayoutDuration",
    "RecalcStyleDuration",
    "JSHeapUsedSize",
  ]) {
    if (before[key] !== undefined && after[key] !== undefined)
      mainThread[key] = Number((after[key] - before[key]).toFixed(4));
  }
  const result = {
    name,
    viewport: [width, height],
    states,
    performance: performanceData,
    mainThread,
    pageErrors: errors,
  };
  const video = page.video();
  await context.close();
  if (video) await rename(await video.path(), join(output, `${name}.webm`));
  return result;
}

async function recordGallery(name, width, height, mobile) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    isMobile: mobile,
    hasTouch: mobile,
    recordVideo: { dir: output, size: { width, height } },
  });
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(galleryUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForFunction(() => document.documentElement.dataset.qaOnlyGalleryCount === "5");
  const top = await page.evaluate(() => {
    const section = document.querySelector("#gallery");
    return section.getBoundingClientRect().top + scrollY;
  });
  const states = [];
  for (const [label, progress] of [
    ["gallery-story-01", 0.1],
    ["gallery-story-02", 0.3],
    ["gallery-story-03", 0.5],
    ["gallery-story-04", 0.7],
    ["gallery-story-05", 0.9],
    ["gallery-story-05-release", 1],
    ["gallery-reverse-story-03", 0.5],
    ["gallery-reverse-story-01", 0.1],
  ]) {
    await waitForScroll(page, top + progress * height * 5);
    const selected = await page.evaluate(() => ({
      label: document.querySelector("#gallery .plp-photo-selectors [aria-pressed='true'] strong")
        ?.textContent,
      stageTop: document.querySelector("#gallery .plp-photo-stage")?.getBoundingClientRect().top,
      nextTop: document.querySelector("#qa-gallery-next")?.getBoundingClientRect().top,
      scrollWidth: document.documentElement.scrollWidth,
      viewportWidth: innerWidth,
    }));
    states.push({ progress, ...selected });
    console.log(`${name}: ${selected.label}`);
  }
  const beforeKeyboard = await page.evaluate(() => scrollY);
  await page.keyboard.press("PageDown");
  await page.waitForTimeout(500);
  const keyboardScroll = await page.evaluate(() => ({
    delta: scrollY,
    stageTop: document.querySelector("#gallery .plp-photo-stage")?.getBoundingClientRect().top,
    scrollWidth: document.documentElement.scrollWidth,
    viewportWidth: innerWidth,
  }));
  keyboardScroll.delta -= beforeKeyboard;
  if (
    keyboardScroll.delta <= 100 ||
    Math.abs(keyboardScroll.stageTop ?? 1000) > 1 ||
    keyboardScroll.scrollWidth !== keyboardScroll.viewportWidth
  ) {
    throw new Error(`Gallery keyboard scroll failed: ${JSON.stringify(keyboardScroll)}`);
  }
  states.push({ keyboardScroll, input: "PageDown" });
  console.log(`${name}: natural keyboard scroll`);
  await waitForScroll(page, top + height * 0.1);
  const beforeGesture = await page.evaluate(() => window.scrollY);
  if (mobile) {
    const touch = await context.newCDPSession(page);
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ id: 0, x: 180, y: 760, radiusX: 6, radiusY: 6, force: 1 }],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ id: 0, x: 180, y: 120, radiusX: 6, radiusY: 6, force: 1 }],
    });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await page.mouse.wheel(0, 900);
  }
  await page.waitForTimeout(500);
  const naturalScroll = await page.evaluate(() => ({
    delta: scrollY,
    stageTop: document.querySelector("#gallery .plp-photo-stage")?.getBoundingClientRect().top,
    scrollWidth: document.documentElement.scrollWidth,
    viewportWidth: innerWidth,
  }));
  naturalScroll.delta -= beforeGesture;
  if (
    naturalScroll.delta <= 100 ||
    Math.abs(naturalScroll.stageTop ?? 1000) > 1 ||
    naturalScroll.scrollWidth !== naturalScroll.viewportWidth
  ) {
    throw new Error(`Gallery natural scroll failed: ${JSON.stringify(naturalScroll)}`);
  }
  states.push({ naturalScroll, input: mobile ? "touch" : "wheel" });
  console.log(`${name}: natural ${mobile ? "touch" : "wheel"} scroll`);
  await waitForScroll(page, top + height * 6);
  const release = await page.evaluate(() => ({
    stageTop: document.querySelector("#gallery .plp-photo-stage")?.getBoundingClientRect().top,
    nextTop: document.querySelector("#qa-gallery-next")?.getBoundingClientRect().top,
    scrollWidth: document.documentElement.scrollWidth,
    viewportWidth: innerWidth,
  }));
  states.push({ release });
  console.log(`${name}: release`);
  const video = page.video();
  await context.close();
  if (video) await rename(await video.path(), join(output, `${name}.webm`));
  return { name, viewport: [width, height], qaOnly: true, states };
}

async function recordReviews(name, width, height, mobile) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    isMobile: mobile,
    hasTouch: mobile,
    recordVideo: { dir: output, size: { width, height } },
  });
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(reviewUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForFunction(
    () => document.documentElement.dataset.qaOnlyReviews === "native-approved-public-quotes",
  );
  const read = () =>
    page.evaluate(() => ({
      quote:
        document
          .querySelector(
            "#reviews .plp-editorial-review-story:not([aria-hidden='true']) blockquote",
          )
          ?.textContent?.trim() ?? null,
      selected:
        document
          .querySelector("#reviews .plp-editorial-dots [aria-pressed='true']")
          ?.getAttribute("aria-label") ?? null,
      cardHeight: document.querySelector("#reviews .plp-editorial-review")?.getBoundingClientRect()
        .height,
    }));
  const first = await read();
  await page.waitForTimeout(7500);
  const auto = await read();
  if (!first.quote || !auto.quote || first.quote === auto.quote) {
    throw new Error("Authentic published review did not auto-advance in normal motion.");
  }
  await page.getByRole("button", { name: "Jeda putar ulasan" }).click();
  const pausedQuote = (await read()).quote;
  await page.waitForTimeout(7500);
  const paused = await read();
  if (paused.quote !== pausedQuote) throw new Error("Review pause control did not stop rotation.");
  await page.getByRole("button", { name: "Lanjutkan putar ulasan" }).click();
  await page.waitForTimeout(7500);
  const resumed = await read();
  if (resumed.quote === pausedQuote) throw new Error("Review rotation did not resume.");
  const nextSelected = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll("#reviews .plp-editorial-dots button")];
    const index = buttons.findIndex((button) => button.getAttribute("aria-pressed") === "true");
    return buttons[(index + 1) % buttons.length]?.getAttribute("aria-label");
  });
  await page.getByRole("button", { name: resumed.selected }).focus();
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(
    (selected) =>
      document
        .querySelector("#reviews .plp-editorial-dots [aria-pressed='true']")
        ?.getAttribute("aria-label") === selected,
    nextSelected,
  );
  const keyboard = await read();
  const video = page.video();
  await context.close();
  if (video) await rename(await video.path(), join(output, `${name}.webm`));
  return { name, viewport: [width, height], qaOnly: true, first, auto, paused, resumed, keyboard };
}

const browser = await chromium.launch({ headless: true });
try {
  const results = [];
  if (process.argv.includes("--review-only")) {
    results.push(await recordReviews("reviews-qa-desktop-1440", 1440, 900, false));
    await writeFile(join(output, "review-motion-evidence.json"), JSON.stringify(results, null, 2));
  } else if (process.argv.includes("--gallery-only")) {
    results.push(await recordGallery("gallery-qa-desktop-1440", 1440, 900, false));
    results.push(await recordGallery("gallery-qa-mobile-390", 390, 844, true));
    await writeFile(join(output, "gallery-motion-evidence.json"), JSON.stringify(results, null, 2));
  } else {
    results.push(await recordLanding("landing-desktop-1440", 1440, 900, false));
    results.push(await recordLanding("landing-mobile-390", 390, 844, true));
    results.push(await recordGallery("gallery-qa-desktop-1440", 1440, 900, false));
    results.push(await recordGallery("gallery-qa-mobile-390", 390, 844, true));
    results.push(await recordReviews("reviews-qa-desktop-1440", 1440, 900, false));
    await writeFile(join(output, "motion-evidence.json"), JSON.stringify(results, null, 2));
  }
  console.log(JSON.stringify(results));
} finally {
  await browser.close();
}
