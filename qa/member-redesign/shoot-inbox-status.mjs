// Inbox + member status captures. Usage: node shoot-inbox-status.mjs [width...]
import { chromium } from "playwright";
const widths = (
  process.argv.slice(2).length ? process.argv.slice(2) : [320, 390, 768, 1024, 1440]
).map(Number);
const cases = [
  ["inbox", "/inbox", "verified"],
  ["inbox-empty", "/inbox", "empty"],
  ["inbox-loading", "/inbox", "loading"],
  ["inbox-error", "/inbox", "verified", "&errorFn=notifications:listMine"],
  ["inbox-detail", "/inbox_/notif_fixture_0001", "verified"],
  ["inbox-detail-expired", "/inbox_/notif_fixture_0001", "expired"],
  ["inbox-detail-missing", "/inbox_/notif_fixture_0001", "empty"],
  ["status-pending", "/__status/pending", "verified"],
  ["status-needs-update", "/__status/needs-update", "verified"],
  ["status-rejected", "/__status/rejected", "verified"],
  ["status-banned", "/__status/banned", "verified"],
  ["status-nav-error", "/__status/nav-error", "verified"],
  ["status-route-error", "/__status/route-error", "verified"],
  ["status-review-form", "/profile", "verified"],
];
const browser = await chromium.launch();
let bad = 0;
for (const w of widths) {
  for (const [name, path, state, extra = ""] of cases) {
    // Parallel edits trigger Vite full reloads; retry a case whose page was reloaded mid-capture.
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const page = await browser.newPage({
          viewport: { width: w, height: 844 },
          reducedMotion: "reduce",
        });
        const errors = [];
        page.on("pageerror", (e) => errors.push(e.message));
        page.on("console", (m) => {
          // The route-error case logs its own diagnostic by design; the "error" state throws on purpose.
          if (
            m.type() === "error" &&
            !/RouteErrorBoundary|fixture (query|render) failed|The above error/.test(m.text())
          )
            errors.push(m.text());
        });
        await page.goto(
          `http://localhost:5199/?state=${state}&path=${encodeURIComponent(path)}${extra}`,
          { timeout: 120000 },
        );
        await page.locator("main").first().waitFor({ timeout: 60000 });
        await page.evaluate(() => document.fonts.ready);
        if (name === "status-review-form") {
          await page.getByRole("button", { name: "Tulis review" }).click();
          await page.locator("#review-text").scrollIntoViewIfNeeded();
        }
        await page.waitForTimeout(150);
        const overflowX = await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        );
        await page.addStyleTag({ content: ".plp-mobile-nav{position:static!important}" });
        await page.screenshot({
          path: `qa/member-redesign/shots/${name}-${w}.png`,
          fullPage: name !== "status-review-form",
        });
        if (overflowX || errors.length) bad++;
        console.log(JSON.stringify({ w, name, overflowX, errors }));
        await page.close();
        break;
      } catch (error) {
        if (attempt === 2) throw error;
      }
    }
  }
}
await browser.close();
process.exitCode = bad ? 1 : 0;
