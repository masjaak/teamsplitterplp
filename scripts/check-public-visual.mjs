#!/usr/bin/env node
import { createServer } from "node:net";
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawn } from "node:child_process";
import { inflateSync } from "node:zlib";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { landingContentReady, visibleImagesReady } from "./visual-readiness.mjs";

const contract = JSON.parse(readFileSync(resolve(process.cwd(), "release-contract.json"), "utf8"));
const baselineRoot = resolve(process.cwd(), "tests/visual-baseline");
const update = process.argv.includes("--update") || process.env.PLP_VISUAL_UPDATE === "1";
const chromePath =
  process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

function getFreePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.close(() => resolvePort(port));
    });
  });
}

async function waitFor(url) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Preview is still starting.
    }
    await delay(200);
  }
  throw new Error(`preview did not become ready: ${url}`);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function decodePng(buffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!buffer.subarray(0, 8).equals(signature)) throw new Error("baseline is not a PNG");
  let offset = 8;
  let width;
  let height;
  let bitDepth;
  let colorType;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    }
    if (type === "IDAT") idat.push(data);
    if (type === "IEND") break;
  }
  if (bitDepth !== 8 || ![2, 6].includes(colorType)) {
    throw new Error("visual contract only supports 8-bit RGB/RGBA PNGs");
  }
  const channels = colorType === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(idat));
  const pixels = Buffer.alloc(height * stride);
  let rawOffset = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[rawOffset++];
    const rowOffset = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? pixels[rowOffset + x - channels] : 0;
      const above = y > 0 ? pixels[rowOffset - stride + x] : 0;
      const upperLeft = y > 0 && x >= channels ? pixels[rowOffset - stride + x - channels] : 0;
      const value = raw[rawOffset++];
      pixels[rowOffset + x] =
        filter === 0
          ? value
          : filter === 1
            ? (value + left) & 255
            : filter === 2
              ? (value + above) & 255
              : filter === 3
                ? (value + Math.floor((left + above) / 2)) & 255
                : (value + paeth(left, above, upperLeft)) & 255;
    }
  }
  return { width, height, channels, pixels };
}

function comparePng(actualPath, baselinePath) {
  const actual = decodePng(readFileSync(actualPath));
  const baseline = decodePng(readFileSync(baselinePath));
  if (actual.width !== baseline.width || actual.height !== baseline.height) {
    throw new Error(
      `visual dimensions changed: ${actual.width}x${actual.height} vs ${baseline.width}x${baseline.height}`,
    );
  }
  const channels = Math.min(actual.channels, baseline.channels);
  let changedPixels = 0;
  const pixels = actual.width * actual.height;
  for (let pixel = 0; pixel < pixels; pixel += 1) {
    const actualOffset = pixel * actual.channels;
    const baselineOffset = pixel * baseline.channels;
    let difference = 0;
    for (let channel = 0; channel < channels; channel += 1) {
      difference += Math.abs(
        actual.pixels[actualOffset + channel] - baseline.pixels[baselineOffset + channel],
      );
    }
    if (difference > 36) changedPixels += 1;
  }
  return changedPixels / pixels;
}

async function capture(page, viewport, outputPath) {
  await page.setViewportSize(viewport);
  await page.goto("/", {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  await page.locator('[data-landing-v3-structure="true"]').waitFor({ timeout: 30000 });
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForFunction(landingContentReady, undefined, { timeout: 30000 });
  await page.waitForFunction(visibleImagesReady, undefined, { timeout: 30000 });
  await page.screenshot({ path: outputPath, animations: "disabled", caret: "hide" });
}

async function checkResponsiveLayout(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/", { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.locator('[data-landing-v3-structure="true"]').waitFor({ timeout: 30000 });
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForFunction(landingContentReady, undefined, { timeout: 30000 });
  await page.waitForFunction(visibleImagesReady, undefined, { timeout: 30000 });

  const layout = await page.evaluate(() => {
    const main = document.querySelector(".plp-home");
    const headline = main?.querySelector("#home .plp-v063-hero-intro h1");
    const headlineStyle = headline ? getComputedStyle(headline) : null;
    const headlineLineHeight = headlineStyle ? Number.parseFloat(headlineStyle.lineHeight) : 0;
    const headlineLines =
      headline && headlineLineHeight
        ? Math.round(headline.getBoundingClientRect().height / headlineLineHeight)
        : 0;
    const hero = main?.querySelector(".plp-hall-portal-hero");
    const heroRect = hero?.getBoundingClientRect();
    const heroActions = Array.from(
      hero?.querySelectorAll(".plp-v063-hero-actions .plp-v063-hero-cta") ?? [],
    ).map((element) => {
      const rect = element.getBoundingClientRect();
      return {
        width: rect.width,
        height: rect.height,
        insideHero: Boolean(heroRect && rect.left >= heroRect.left && rect.right <= heroRect.right),
      };
    });
    const community = main?.querySelector("#community");
    const heroToCommunityGap =
      hero && community
        ? community.getBoundingClientRect().top - hero.getBoundingClientRect().bottom
        : Number.POSITIVE_INFINITY;
    const mapStats = Array.from(main?.querySelectorAll(".plp-a-map-rail dl > div") ?? []).map(
      (element) => {
        const rect = element.getBoundingClientRect();
        const label = element.querySelector("dt");
        return {
          width: rect.width,
          labelWidth: label?.clientWidth ?? 0,
          labelScrollWidth: label?.scrollWidth ?? Number.POSITIVE_INFINITY,
        };
      },
    );
    const sectionOverflows = Array.from(main?.querySelectorAll("section") ?? [])
      .filter((section) => section.scrollWidth > section.clientWidth + 1)
      .map((section) => section.className);
    const touchTargets = Array.from(
      main?.querySelectorAll(
        ".plp-public-mobile-menu summary, #gallery .plp-photo-selectors button, #plp-map-region, #join .plp-v063-hero-cta",
      ) ?? [],
    ).map((element) => element.getBoundingClientRect().height);
    const ctaButton = main?.querySelector("#join .plp-v063-hero-cta");
    const ctaActions = main?.querySelector("#join .plp-v063-hero-actions");

    return {
      viewportWidth: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      headlineLines,
      heroActions,
      heroToCommunityGap,
      mapStats,
      sectionOverflows,
      touchTargets,
      ctaButtonWidth: ctaButton?.getBoundingClientRect().width ?? 0,
      ctaActionsWidth: ctaActions?.getBoundingClientRect().width ?? 0,
      footerWidth: main?.querySelector(".plp-public-footer")?.getBoundingClientRect().width ?? 0,
    };
  });

  assert.equal(
    layout.documentWidth,
    width,
    `${width}px homepage has horizontal page overflow (${layout.documentWidth}px)`,
  );
  assert.deepEqual(
    layout.sectionOverflows,
    [],
    `${width}px homepage sections overflow their layout containers`,
  );

  if (width <= 767) {
    assert.ok(
      layout.headlineLines <= 2,
      `${width}px hero headline wraps to ${layout.headlineLines} lines`,
    );
    assert.equal(layout.heroActions.length, 2, `${width}px hero CTA count changed`);
    assert.ok(
      layout.heroActions.every(
        (action) => action.height >= 40 && action.width > 0 && action.insideHero,
      ),
      `${width}px hero CTA is too small or outside the hero frame`,
    );
    assert.ok(
      layout.heroToCommunityGap >= -1 && layout.heroToCommunityGap <= 72,
      `${width}px gap after the Hall is excessive`,
    );
    assert.equal(layout.mapStats.length, 3, `${width}px map stats count changed`);
    const statWidths = layout.mapStats.map((stat) => stat.width);
    assert.ok(
      Math.max(...statWidths) - Math.min(...statWidths) <= 2,
      `${width}px map stats are not three equal columns`,
    );
    assert.ok(
      layout.mapStats.every((stat) => stat.labelScrollWidth <= stat.labelWidth + 1),
      `${width}px map stat label overflows its column`,
    );
    assert.ok(
      layout.touchTargets.length > 0 && Math.min(...layout.touchTargets) >= 40,
      `${width}px visible controls have too little touch height`,
    );
    assert.ok(layout.ctaButtonWidth > 0 && layout.ctaButtonWidth <= layout.ctaActionsWidth + 1);
    assert.ok(layout.footerWidth > 0 && layout.footerWidth <= width);
  }

  console.log(`✅ homepage layout ${width}px`);
}

async function main() {
  mkdirSync(baselineRoot, { recursive: true });
  let preview;
  let baseUrl = process.env.PLP_VISUAL_BASE_URL;
  if (!baseUrl) {
    const port = await getFreePort();
    preview = spawn(
      "npm",
      ["run", "preview", "--", "--host", "127.0.0.1", "--port", String(port)],
      {
        cwd: process.cwd(),
        stdio: "ignore",
      },
    );
    baseUrl = `http://127.0.0.1:${port}`;
    await waitFor(`${baseUrl}/`);
  }
  const browser = await chromium.launch({ executablePath: chromePath });
  const context = await browser.newContext({ baseURL: baseUrl });
  await context.setExtraHTTPHeaders({ "x-plp-visual-contract": "1" });
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: "reduce" });
  try {
    for (const [name, viewport] of Object.entries({
      desktop: contract.visual.desktopViewport,
      mobile: contract.visual.mobileViewport,
    })) {
      const baselinePath = resolve(process.cwd(), contract.visual[name]);
      const actualPath = resolve(baselineRoot, `.current-${name}.png`);
      await capture(page, viewport, actualPath);
      if (update || !existsSync(baselinePath)) {
        if (!update)
          throw new Error(
            `missing ${name} baseline; run PLP_VISUAL_UPDATE=1 npm run check:public-visual once`,
          );
        copyFileSync(actualPath, baselinePath);
        console.log(`✅ ${name} baseline written`);
        continue;
      }
      const ratio = comparePng(actualPath, baselinePath);
      if (ratio > contract.visual.maxChangedPixelRatio) {
        throw new Error(
          `${name} visual diff ${((ratio || 0) * 100).toFixed(3)}% exceeds ${(contract.visual.maxChangedPixelRatio * 100).toFixed(3)}%`,
        );
      }
      console.log(`✅ ${name} visual diff ${((ratio || 0) * 100).toFixed(3)}%`);
    }

    for (const width of [375, 390, 430, 768, 1440, 1920]) {
      await checkResponsiveLayout(page, width);
    }
  } finally {
    await browser.close();
    if (preview) preview.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(
    `❌ public visual contract failed: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
});
