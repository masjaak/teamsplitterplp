// Tournament/bracket screens × states × widths. Usage: node shoot-tournament.mjs [width...]
import { chromium } from "playwright";
const widths = process.argv.slice(2).map(Number).filter(Boolean);
const shots = [
  ["tournament-portal", "/t"],
  ["tournament-detail", "/tournament/t1"],
  ["tournament-player", "/tournament/t1/player/tp1"],
  ["bracket-room", "/room/R1/bracket"],
];
const browser = await chromium.launch();
for (const w of widths.length ? widths : [320, 390, 768, 1024, 1440]) {
  for (const [name, url] of shots) {
    for (const state of ["verified", "loading", "empty"]) {
      const page = await browser.newPage({ viewport: { width: w, height: 844 }, reducedMotion: "reduce" });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      await page.goto(`http://localhost:5199/?state=${state}&path=${encodeURIComponent(url)}`, { timeout: 180000 });
      await page.waitForLoadState("networkidle", { timeout: 180000 });
      await page.evaluate(() => document.fonts.ready);
      const overflowX = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      await page.addStyleTag({ content: ".plp-mobile-nav{position:static!important}" });
      if (state === "verified") await page.screenshot({ path: `qa/member-redesign/shots/${name}-${w}.png`, fullPage: true });
      console.log(JSON.stringify({ w, name, state, overflowX, errors: errors.slice(0, 2) }));
      await page.close();
    }
  }
}
await browser.close();
