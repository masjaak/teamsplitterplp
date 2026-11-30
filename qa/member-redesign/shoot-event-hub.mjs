// Member Event Hub fixture captures + horizontal overflow measurement.
// Usage (harness running on :5199): node qa/member-redesign/shoot-event-hub.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const out = "qa/release-c/member-event-hub";
mkdirSync(out, { recursive: true });
const scenarios = ["ongoing", "completed", "invite", "solo"];
const widths = [1440, 390, 360, 320];
const browser = await chromium.launch();
const metrics = [];
for (const hub of scenarios) {
  for (const width of widths) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`http://localhost:${process.env.HARNESS_PORT ?? 5199}/?state=verified&path=/event-hub&hub=${hub}`);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    const measured = await page.evaluate(() => ({
      innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      // Elements whose box pokes past the viewport (ignores intentional scroll regions).
      offenders: [...document.querySelectorAll("body *")]
        .filter((node) => {
          const rect = node.getBoundingClientRect();
          if (rect.width === 0 || rect.right <= innerWidth + 0.5) return false;
          return !node.closest('[role="region"][tabindex="0"], .overflow-x-auto');
        })
        .slice(0, 5)
        .map((node) => `${node.tagName.toLowerCase()}.${node.className}`.slice(0, 80)),
      sections: [...document.querySelectorAll(".plp-m-hub-section, .plp-m-hub-event")].map(
        (node) => node.getAttribute("aria-label"),
      ),
    }));
    await page.addStyleTag({ content: ".plp-mobile-nav{position:static!important}" });
    await page.screenshot({ path: `${out}/${hub}-${width}.png`, fullPage: true });
    const overflow = Math.max(0, measured.scrollWidth - measured.innerWidth);
    metrics.push({ hub, width, overflow, offenders: measured.offenders, sections: measured.sections, errors });
    console.log(JSON.stringify(metrics.at(-1)));
    await page.close();
  }
}
await browser.close();
writeFileSync(`${out}/metrics.json`, `${JSON.stringify(metrics, null, 2)}\n`);
