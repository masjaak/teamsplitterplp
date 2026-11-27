// /members states. Usage: node shoot-merch-members.mjs [width...]
import { chromium } from "playwright";
const widths = (
  process.argv.slice(2).length ? process.argv.slice(2) : ["320", "390", "768", "1024", "1440"]
).map(Number);
const browser = await chromium.launch();
for (const state of ["verified", "loading", "empty", "error"]) {
  for (const w of widths) {
    const page = await browser.newPage({
      viewport: { width: w, height: 844 },
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on(
      "console",
      (m) =>
        m.type() === "error" &&
        !/fixture query failed|error boundary|The above error/i.test(m.text()) &&
        errors.push(m.text()),
    );
    let overflowX;
    // Parallel edits trigger Vite full reloads; retry the capture a few times.
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        errors.length = 0;
        await page.goto(`http://localhost:5199/?state=${state}&path=/members`);
        await page.waitForTimeout(state === "loading" ? 1500 : 500);
        await page.evaluate(() => document.fonts.ready);
        overflowX = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
        await page.screenshot({
          path: `qa/member-redesign/shots/members-${state}-${w}.png`,
          fullPage: true,
        });
        break;
      } catch (e) {
        if (attempt === 3) throw e;
      }
    }
    console.log(JSON.stringify({ state, w, overflowX, errors }));
    await page.close();
  }
}
await browser.close();
