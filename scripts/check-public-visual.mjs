#!/usr/bin/env node
import { createServer } from "node:net";
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawn } from "node:child_process";
import { inflateSync } from "node:zlib";
import { chromium } from "playwright";
import {
  landingContentReady,
  reducedMotionHallReady,
  visibleImagesReady,
  waitForPreviewReady,
} from "./visual-readiness.mjs";
import { checkScrollMotion, MOTION_VIEWPORTS } from "./public-motion-check.mjs";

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
  await page.waitForFunction(reducedMotionHallReady, undefined, { timeout: 30000 });
  await page.waitForFunction(visibleImagesReady, undefined, { timeout: 30000 });
  await page.screenshot({ path: outputPath, animations: "disabled", caret: "hide" });
}

async function checkResponsiveLayout(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/", { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.locator('[data-landing-v3-structure="true"]').waitFor({ timeout: 30000 });
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForFunction(landingContentReady, undefined, { timeout: 30000 });
  await page.waitForFunction(reducedMotionHallReady, undefined, { timeout: 30000 });
  await page.waitForFunction(visibleImagesReady, undefined, { timeout: 30000 });

  const layout = await page.evaluate(() => {
    const main = document.querySelector('main[data-landing-v3-structure="true"]');
    const headline = main?.querySelector("#hero-title");
    const headlineStyle = headline ? getComputedStyle(headline) : null;
    const headlineLineHeight = headlineStyle ? Number.parseFloat(headlineStyle.lineHeight) : 0;
    const headlineLines =
      headline && headlineLineHeight
        ? Math.round(headline.getBoundingClientRect().height / headlineLineHeight)
        : 0;
    const hero = main?.querySelector("#home");
    const heroRect = hero?.getBoundingClientRect();
    const heroActions = Array.from(
      hero?.querySelectorAll(".plp-v063-hero-actions a[data-plp-button]") ?? [],
    ).map((element) => {
      const rect = element.getBoundingClientRect();
      return {
        width: rect.width,
        height: rect.height,
        insideHero: Boolean(heroRect && rect.left >= heroRect.left && rect.right <= heroRect.right),
      };
    });
    const mapStats = Array.from(main?.querySelectorAll("#map .plp-a-map-rail dl > div") ?? []);
    const sectionOverflows = Array.from(main?.querySelectorAll("section") ?? [])
      .filter((section) => section.scrollWidth > section.clientWidth + 1)
      .map((section) => section.className);
    const menuTarget = main?.querySelector(".plp-public-mobile-menu summary");
    const footer = main?.querySelector(".plp-public-footer");
    const sections = [
      "#home",
      "#community",
      "#mabar",
      "#gallery",
      "#map",
      ".plp-champions-section",
      "#hub",
      "#merch",
      "#reviews",
      "#join",
      ".plp-public-footer",
    ].map((selector) => main?.querySelector(selector));
    const sectionOrder =
      sections.every(Boolean) &&
      sections.every(
        (section, index) =>
          index === 0 ||
          (sections[index - 1]?.compareDocumentPosition(section) ?? 0) &
            Node.DOCUMENT_POSITION_FOLLOWING,
      );

    return {
      viewportWidth: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      headlineLines,
      heroActions,
      sectionOrder,
      sectionOverflows,
      mapStatsCount: mapStats.length,
      menuTargetHeight: menuTarget?.getBoundingClientRect().height ?? 0,
      footerWidth: footer?.getBoundingClientRect().width ?? 0,
      hasEmptyGalleryShell: Boolean(main?.querySelector("#gallery .plp-photo-selectors--empty")),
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
  assert.ok(layout.sectionOrder, `${width}px Landing sections are missing or out of order`);
  assert.equal(layout.mapStatsCount, 3, `${width}px map summary count changed`);
  assert.ok(layout.hasEmptyGalleryShell, `${width}px Gallery empty presentation is missing`);
  assert.ok(layout.footerWidth > 0 && layout.footerWidth <= width);

  if (width <= 767) {
    assert.ok(
      layout.headlineLines <= 2,
      `${width}px hero headline wraps to ${layout.headlineLines} lines`,
    );
    assert.equal(layout.heroActions.length, 2, `${width}px hero CTA count changed`);
    assert.ok(
      layout.heroActions.every(
        (action) => action.height >= 44 && action.width > 0 && action.insideHero,
      ),
      `${width}px hero CTA is too small or outside the hero frame`,
    );
    assert.ok(layout.menuTargetHeight >= 44, `${width}px mobile menu target is too short`);
  }

  console.log(`✅ homepage layout ${width}px`);
}

async function main() {
  mkdirSync(baselineRoot, { recursive: true });
  let preview;
  let browser;
  try {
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
      await waitForPreviewReady(`${baseUrl}/`, preview);
    }
    browser = await chromium.launch({ executablePath: chromePath });
    const context = await browser.newContext({ baseURL: baseUrl });
    await context.setExtraHTTPHeaders({ "x-plp-visual-contract": "1" });
    const page = await context.newPage();
    await page.emulateMedia({ reducedMotion: "reduce" });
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

    for (const width of [375, 390, 430, 768, 1280, 1440, 1920]) {
      await checkResponsiveLayout(page, width);
    }
    for (const viewport of MOTION_VIEWPORTS) {
      await checkScrollMotion(browser, baseUrl, viewport);
    }
  } finally {
    try {
      if (browser) await browser.close();
    } finally {
      if (preview && preview.exitCode === null && preview.signalCode === null)
        preview.kill("SIGTERM");
    }
  }
}

main().catch((error) => {
  console.error(
    `❌ public visual contract failed: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
});
