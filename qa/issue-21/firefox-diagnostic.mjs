import { firefox } from "playwright";
import { writeFile } from "node:fs/promises";
const browser = await firefox.launch({ headless: false });
try {
  const page = await browser.newPage({
    viewport: { width: 375, height: 844 },
    reducedMotion: "no-preference",
  });
  await page.bringToFront();
  await page.goto("http://127.0.0.1:5183/qa/issue-21/index.html", { waitUntil: "networkidle" });
  await page.evaluate(() => {
    window.framesSeen = 0;
    window.scrollsSeen = 0;
    const tick = () => {
      window.framesSeen++;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    addEventListener("scroll", () => window.scrollsSeen++);
  });
  const rows = [];
  for (const p of [0, 0.4, 0.75, 0.99, 0.4, 0]) {
    await page.evaluate((p) => {
      const e = document.querySelector("#gallery");
      scrollTo({
        top: e.getBoundingClientRect().top + scrollY + p * 3 * innerHeight,
        behavior: "instant",
      });
    }, p);
    await page.waitForTimeout(1500);
    rows.push(
      await page.evaluate((p) => {
        const e = document.querySelector("#gallery"),
          track = e.querySelector(".plp-photo-track"),
          stage = e.querySelector(".plp-photo-stage");
        return {
          p,
          visible: document.visibilityState,
          framesSeen: window.framesSeen,
          scrollsSeen: window.scrollsSeen,
          scrollY,
          viewport: innerHeight,
          stage: stage.getBoundingClientRect().toJSON(),
          track: track.getBoundingClientRect().toJSON(),
          enhanced: track.dataset.scrollDriven,
          styles: track.getAttribute("style"),
          selected: [...e.querySelectorAll("button")].map((b) => b.getAttribute("aria-pressed")),
        };
      }, p),
    );
  }
  await writeFile("qa/issue-21/firefox-diagnostic.json", JSON.stringify(rows, null, 2));
  console.log(rows);
} finally {
  await browser.close();
}
