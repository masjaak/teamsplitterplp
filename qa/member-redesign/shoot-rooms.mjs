// Rooms + room detail captures. Usage: node shoot-rooms.mjs [width...]
import { chromium } from "playwright";
const widths = (
  process.argv.slice(2).length ? process.argv.slice(2) : [320, 390, 768, 1024, 1440]
).map(Number);
const targets = [
  ["jadwal", "/jadwal", ["verified", "empty", "loading", "error"]],
  ["detail", "/room/c4g5jm", ["verified", "empty", "loading", "error"]],
];
const browser = await chromium.launch();
const only = process.env.ONLY;
for (const [name, path, states] of targets.filter(([n]) => !only || n === only))
  for (const state of states)
    for (const w of widths)
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const page = await browser.newPage({
            viewport: { width: w, height: 844 },
            reducedMotion: "reduce",
          });
          const errors = [];
          // shortcut: shared fixture lacks ConvexReactClient (needed via lib/convex.ts); append it per request until the coordinator adds the export.
          await page.route(/\/fixtures\/convex-react\.ts/, async (route) => {
            const res = await route.fetch();
            const body = await res.text();
            await route.fulfill({
              response: res,
              body: /ConvexReactClient/.test(body)
                ? body
                : body + "\nexport class ConvexReactClient { constructor() {} }\n",
            });
          });
          page.on("pageerror", (e) => errors.push(e.message));
          page.on(
            "console",
            (m) =>
              m.type() === "error" &&
              !/fixture query failed|The above error/.test(m.text()) &&
              errors.push(m.text()),
          );
          await page.goto(
            `http://localhost:5199/?state=${state}&path=${encodeURIComponent(path)}`,
            { timeout: 120000 },
          );
          await page.waitForLoadState("networkidle");
          await page.evaluate(() => document.fonts.ready);
          const overflowX = await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          );
          await page.addStyleTag({ content: ".plp-mobile-nav{position:static!important}" });
          await page.screenshot({
            path: `qa/member-redesign/shots/rooms-${name}-${state}-${w}.png`,
            fullPage: true,
          });
          console.log(JSON.stringify({ name, state, w, overflowX, errors: errors.slice(0, 2) }));
          await page.close();
          break;
        } catch (e) {
          // Parallel edits trigger Vite reloads mid-capture; retry the same shot.
          console.error(`retry ${name} ${state} ${w}: ${e.message.split("\n")[0]}`);
        }
      }
await browser.close();
