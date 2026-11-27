// Basemap failure/recovery against the real provider. Usage: node qa/member-redesign/map-failures.mjs
import { chromium } from "playwright";
const url = "http://localhost:5199/?state=verified&path=/map";
const sw = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
async function run(name, launchArgs, setup, after) {
  const browser = await chromium.launch({ args: launchArgs });
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 100)));
  await setup?.(page);
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("path.leaflet-interactive", { timeout: 20000 }).catch(() => {});
  const fallback = await page.waitForSelector("[data-map-fallback]", { timeout: 20000 }).then(() => true, () => false);
  const markers = await page.locator("path.leaflet-interactive").count();
  const result = { name, fallback, markers, pageErrors: errors.length };
  if (after) Object.assign(result, await after(page));
  await page.screenshot({ path: `qa/member-redesign/shots/map-failure-${name}.png` });
  console.log(JSON.stringify(result));
  await browser.close();
}
// Style request fails, then network recovers and the user retries.
await run("style-blocked", sw, (p) => p.route("**/styles/positron", (r) => r.abort()), async (p) => {
  await p.unroute("**/styles/positron");
  await p.getByRole("button", { name: "Muat ulang peta" }).click();
  const recovered = await p.waitForSelector("[data-map-fallback]", { state: "detached", timeout: 15000 }).then(() => true, () => false);
  await p.waitForTimeout(2000);
  return { recoveredAfterRetry: recovered, canvas: await p.locator(".maplibregl-canvas, .leaflet-container canvas").count() };
});
// All vector tiles fail (style ok): markers stay, no fatal notice.
await run("tiles-blocked", sw, (p) => p.route(/tiles\.openfreemap\.org\/.*\.pbf/, (r) => r.abort()));
// Whole provider offline.
await run("provider-offline", sw, (p) => p.route(/openfreemap\.org/, (r) => r.abort()));
// Slow style: still pending after the 12 s timeout → notice.
await run("style-slow", sw, (p) => p.route("**/styles/positron", async (r) => { await new Promise((x) => setTimeout(x, 30000)); r.continue().catch(() => {}); }));
// No WebGL.
await run("no-webgl", ["--disable-gpu", "--disable-software-rasterizer", "--disable-webgl", "--disable-3d-apis"]);
