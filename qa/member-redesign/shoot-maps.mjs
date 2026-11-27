// Real-provider map capture for /map and /distribution-map. Usage: node shoot-maps.mjs <tag> [widths...]
// Records basemap requests (host + status) so provider behaviour is proven, not assumed.
import { chromium } from "playwright";
const [tag = "now", ...ws] = process.argv.slice(2);
const widths = ws.length ? ws.map(Number) : [320, 390, 768, 1024, 1440];
const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
for (const path of ["/map", "/distribution-map"]) {
  for (const w of widths) {
    const page = await browser.newPage({ viewport: { width: w, height: 900 } });
    const errors = [];
    const net = {};
    page.on("pageerror", (e) => errors.push(e.message.slice(0, 140)));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 140)));
    page.on("response", (r) => {
      const u = new URL(r.url());
      if (!/cartocdn|openfreemap|openstreetmap/.test(u.host)) return;
      const kind = /glyph|fonts/.test(u.pathname)
        ? "glyph"
        : /\.pbf|\/\d+\/\d+\/\d+/.test(u.pathname)
          ? "tile"
          : /sprite/.test(u.pathname)
            ? "sprite"
            : "style";
      const k = `${u.host} ${kind} ${r.status()}`;
      net[k] = (net[k] ?? 0) + 1;
    });
    const t0 = Date.now();
    await page.goto(`http://localhost:5199/?state=verified&path=${path}`, {
      waitUntil: "networkidle",
    });
    await page.waitForSelector(".leaflet-control-attribution", { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(2500);
    const r = await page.evaluate(() => ({
      overflowX: document.documentElement.scrollWidth > innerWidth,
      canvas: !!document.querySelector(".leaflet-container canvas, .maplibregl-canvas"),
      attribution:
        document.querySelector(".leaflet-control-attribution")?.textContent?.trim() ?? null,
      markers: document.querySelectorAll("path.leaflet-interactive").length,
      fallback:
        document.querySelector("[data-map-fallback]")?.textContent?.trim().slice(0, 60) ?? null,
    }));
    await page.screenshot({
      path: `qa/member-redesign/shots/map-${tag}-${path.slice(1)}-${w}.png`,
    });
    console.log(
      JSON.stringify({ tag, path, w, ms: Date.now() - t0, ...r, net, errors: errors.slice(0, 3) }),
    );
    await page.close();
  }
}
await browser.close();
