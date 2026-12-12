// Scroll-step motion contract for the public homepage (motion enabled, unlike the pixel check).
// Regression 2026-12-12: at 736-759px desktop windows the activity section toggled its enhanced
// layout on every frame, so the copy flickered, merch/reviews jumped and the marquee snapped back.
import assert from "node:assert/strict";

export const MOTION_VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1440, height: 740 },
  { width: 390, height: 844 },
];

const sample = () => {
  const top = (id) => document.getElementById(id)?.getBoundingClientRect().top ?? null;
  const text = document.querySelector(".plp-closing-prelude p");
  return {
    y: scrollY,
    max: document.documentElement.scrollHeight - innerHeight,
    enhanced: document.getElementById("mabar")?.dataset.enhanced ?? null,
    merch: top("merch"),
    reviews: top("reviews"),
    textX: text ? new DOMMatrix(getComputedStyle(text).transform).m41 : null,
  };
};

export async function checkScrollMotion(browser, baseUrl, viewport, { step = 100 } = {}) {
  const context = await browser.newContext({
    baseURL: baseUrl,
    viewport,
    isMobile: viewport.width < 900,
    hasTouch: viewport.width < 900,
    reducedMotion: "no-preference",
  });
  const label = `${viewport.width}x${viewport.height}`;
  try {
    const page = await context.newPage();
    await page.goto("/", { waitUntil: "load" });
    // Async sections (map, merch, reviews, stories) settle before the scroll walk starts.
    await page.waitForTimeout(2500);
    const frames = [];
    let previous = await page.evaluate(sample);
    for (let i = 0; i < 400 && previous.y < previous.max - 1; i += 1) {
      const current = await page.evaluate(async ({ step, sampleSource }) => {
        scrollBy({ top: step, behavior: "instant" });
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        return new Function(`return (${sampleSource})()`)();
      }, { step, sampleSource: sample.toString() });
      frames.push([previous, current]);
      previous = current;
    }
    assert.ok(frames.length > 20, `${label} scroll walk too short`);

    const flips = frames.filter(([a, b]) => a.enhanced !== b.enhanced).length;
    assert.equal(flips, 0, `${label} activity layout toggled ${flips}x during a steady scroll`);

    for (const id of ["merch", "reviews"]) {
      // Not sticky: it must move exactly with the page, or layout above it shifted.
      const jumps = frames.filter(([a, b]) => a[id] !== null && Math.abs(a[id] - b[id] - (b.y - a.y)) > 2);
      assert.deepEqual(jumps.map(([, b]) => Math.round(b.y)), [], `${label} #${id} jumped while scrolling`);
    }
    const merchSeen = frames.some(([, b]) => b.merch !== null && b.merch < viewport.height && b.merch > -viewport.height / 2);
    assert.ok(merchSeen, `${label} #merch never entered the viewport`);

    const backwards = frames.filter(([a, b]) => a.textX !== null && b.textX > a.textX + 0.5);
    assert.deepEqual(backwards.map(([, b]) => Math.round(b.y)), [], `${label} closing marquee moved backwards`);
    console.log(`✅ scroll motion ${label} (${frames.length} steps)`);
  } finally {
    await context.close();
  }
}
