import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
const [base = "http://localhost:4207", label = "built"] = process.argv.slice(2);
const out = `qa/motion-priority/${label}-contrast`;
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const rgb = (value) => value.match(/[\d.]+/g).map(Number);
const blend = (front, back) =>
  front.slice(0, 3).map((v, i) => v * (front[3] ?? 1) + back[i] * (1 - (front[3] ?? 1)));
const luminance = (color) =>
  color
    .map((v) => v / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) =>
  (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
assert.equal(contrast([255, 255, 255], [0, 0, 0]), 21);
try {
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('.plp-photo-track[data-scroll-driven="true"]');
  await page
    .locator(".plp-photo-track")
    .evaluate((el) =>
      scrollTo({
        top: scrollY + el.getBoundingClientRect().top + (el.offsetHeight - innerHeight) * 0.8,
        behavior: "instant",
      }),
    );
  await page.waitForTimeout(600);
  const colors = await page.locator("#gallery").evaluate((el) => {
    const background = getComputedStyle(
      el.querySelector(".plp-photo-story:not([aria-hidden]) .plp-photo-placeholder"),
    ).backgroundColor;
    const panel = getComputedStyle(el.querySelector(".plp-photo-selectors")).backgroundColor;
    const button = el.querySelector('.plp-photo-selectors [aria-pressed="true"]');
    return {
      background,
      panel,
      button: getComputedStyle(button).backgroundColor,
      small: getComputedStyle(button.querySelector("small")).color,
      strong: getComputedStyle(button.querySelector("strong")).color,
    };
  });
  const background = blend(rgb(colors.button), blend(rgb(colors.panel), rgb(colors.background)));
  const ratios = Object.fromEntries(
    ["small", "strong"].map((key) => [
      key,
      contrast(blend(rgb(colors[key]), background), background),
    ]),
  );
  await writeFile(`${out}/result.json`, JSON.stringify({ colors, ratios }, null, 2));
  console.log({ ratios });
  assert.ok(
    Object.values(ratios).every((ratio) => ratio >= 4.5),
    "Pending selector text requires AA contrast",
  );
} finally {
  await browser.close();
}
