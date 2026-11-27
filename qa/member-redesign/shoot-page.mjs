// Full-page capture of one harness route. Usage: node shoot-page.mjs <path> <state> <width...>
import { chromium } from "playwright";
const [path, state, ...widths] = process.argv.slice(2);
const browser = await chromium.launch();
for (const w of widths.map(Number)) {
  const page = await browser.newPage({
    viewport: { width: w, height: 844 },
    reducedMotion: "reduce",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`http://localhost:5199/?state=${state}&path=${path}`);
  // Lazy images below the fold: scroll through so the capture shows real media.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    scrollTo(0, 0);
  });
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  const overflowX = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  // Hide the fixed mobile nav so the full-page capture mirrors the Pen frame flow.
  await page.addStyleTag({ content: ".plp-mobile-nav{position:static!important}" });
  await page.screenshot({
    path: `qa/member-redesign/shots/${path.slice(1)}-${state}-${w}-full.png`,
    fullPage: true,
  });
  console.log(JSON.stringify({ w, state, overflowX, errors }));
  await page.close();
}
await browser.close();
