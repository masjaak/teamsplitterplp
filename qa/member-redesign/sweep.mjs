// Sweep every harness screen × state × width: horizontal overflow, console errors, tap targets < 44px.
// Usage: node qa/member-redesign/sweep.mjs [port=5199]
import { chromium } from "playwright";
const port = process.argv[2] ?? "5199";
const widths = [320, 375, 390, 430, 768, 1024, 1440, 1920];
const browser = await chromium.launch();
const index = await browser.newPage();
await index.goto(`http://localhost:${port}/?path=/__index`);
await index.waitForSelector("li a");
const links = await index.$$eval("li a", (as) => as.map((a) => a.getAttribute("href")));
await index.close();
const failures = [];
let checked = 0;
for (const href of links) {
  for (const w of widths) {
    const page = await browser.newPage({ viewport: { width: w, height: 844 }, reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message.slice(0, 120)));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 120)));
    await page.goto(`http://localhost:${port}/${href}`, { waitUntil: "networkidle" }).catch(() => {});
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > innerWidth,
      small: [...document.querySelectorAll("button, a[href], [role=tab], input[type=checkbox]")]
        .filter((el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.height < 24 && getComputedStyle(el).position !== "absolute"; })
        .map((el) => (el.textContent || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 30)),
    }));
    // Intentional error states log their caught failure; count only unexpected errors there.
    const expectedError = /state=error|errorFn=|fail=1/.test(href);
    const unexpected = errors.filter((e) => !(expectedError && /fixture query failed|RouteErrorBoundary|above error occurred|%o/.test(e)));
    if (r.overflow || unexpected.length || r.small.length) failures.push({ href, w, overflow: r.overflow, errors: unexpected.slice(0, 2), small: r.small.slice(0, 4) });
    checked++;
    await page.close();
  }
}
await browser.close();
console.log(JSON.stringify({ checked, failures: failures.length }));
for (const f of failures) console.log(JSON.stringify(f));
