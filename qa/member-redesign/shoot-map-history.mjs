// Map + History captures. Usage: node shoot-map-history.mjs [widths...]
// Each route × state × width: full-page PNG, overflowX and console errors.
// Interactions: history detail (Lihat detail), Match Detail tab; map city select + search.
import { chromium } from "playwright";
const widths = process.argv.slice(2).map(Number);
const W = widths.length ? widths : [320, 390, 768, 1024, 1440];
const browser = await chromium.launch();
const shot = async (page, name) => {
  await page.addStyleTag({ content: ".plp-mobile-nav{position:static!important}" });
  await page.screenshot({ path: `qa/member-redesign/shots/${name}.png`, fullPage: true });
};
// Third-party map tiles are not app errors; offline tile failures are expected in the harness.
const appError = (t) => !/basemaps\.cartocdn|Failed to load resource|fixture query failed/.test(t);
for (const w of W) {
  for (const route of ["map", "history"]) {
    for (const state of ["verified", "empty", "loading", "error"]) {
      const page = await browser.newPage({
        viewport: { width: w, height: 844 },
        reducedMotion: "reduce",
      });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on(
        "console",
        (m) => m.type() === "error" && appError(m.text()) && errors.push(m.text()),
      );
      const fn =
        route === "map"
          ? "memberDirectory:getLiveMemberDistribution"
          : "playerHistory:getPlayerHistoryPage";
      const q = state === "error" ? `state=verified&errorFn=${fn}` : `state=${state}`;
      await page.goto(`http://localhost:5199/?${q}&path=/${route}`, {
        waitUntil: "domcontentloaded",
      });
      await page.waitForTimeout(1500);
      await page.evaluate(() => document.fonts.ready);
      const overflowX = await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      );
      await shot(page, `${route}-${state}-${w}`);
      const note = {};
      if (state === "verified" && route === "history") {
        await page.getByRole("tab", { name: /Match Detail/ }).click();
        note.matchRows = await page.locator(".plp-m-history-match").count();
        await shot(page, `history-matches-${w}`);
        await page.getByRole("tab", { name: /Turnamen/ }).click();
        await page.getByRole("button", { name: "Lihat detail" }).first().click();
        note.detailMatches = await page.locator(".plp-m-history-match").count();
        note.detailOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        );
        await shot(page, `history-detail-${w}`);
      }
      if (state === "verified" && route === "map") {
        await page.locator(".plp-m-map-row").first().click();
        note.detail = await page.locator(".plp-m-map-detail h2").textContent();
        note.detailOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        );
        await shot(page, `map-selected-${w}`);
        await page.fill("#map-search", "tang");
        note.searchRows = await page.locator(".plp-m-map-row").count();
      }
      console.log(JSON.stringify({ w, route, state, overflowX, ...note, errors }));
      await page.close();
    }
  }
}
await browser.close();
