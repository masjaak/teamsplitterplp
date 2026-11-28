// Regression: province dropdown must paint above the rendered map (Pen /map).
// Samples screenshot pixels at each visible option over the map area and checks they show the
// dropdown surface, then selects a province and checks the map still pans afterwards.
// Usage: node qa/member-redesign/dropdown-over-map.mjs <tag> <port> [widths...]
import { chromium } from "playwright";
import sharp from "sharp";
const [tag = "now", port = "5199", ...ws] = process.argv.slice(2);
const widths = ws.length ? ws.map(Number) : [320, 390, 430, 768, 1024, 1440];
const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
let failed = false;
for (const w of widths) {
  const page = await browser.newPage({ viewport: { width: w, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 100)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 100)));
  await page.goto(`http://localhost:${port}/?state=verified&path=/map`, {
    waitUntil: "networkidle",
  });
  await page.waitForSelector(".leaflet-control-attribution", { timeout: 20000 });
  await page.waitForTimeout(1500);
  // Bring the map directly under the filters so the open list must overlap it.
  await page.getByRole("combobox").first().scrollIntoViewIfNeeded();
  await page.getByRole("combobox").first().click();
  await page.waitForSelector("[role=option]");
  await page.waitForTimeout(300);
  const geo = await page.evaluate(() => {
    const map = document.querySelector(".leaflet-container").getBoundingClientRect();
    const opts = [...document.querySelectorAll("[role=option]")]
      .map((o) => o.getBoundingClientRect())
      .filter(
        (b) => b.top >= map.top && b.bottom <= Math.min(map.bottom, innerHeight) && b.height > 0,
      )
      .map((b) => ({
        x: Math.round(Math.min(b.right, map.right) - 12),
        y: Math.round(b.top + b.height / 2),
      }));
    return { opts, overlap: opts.length };
  });
  const shot = await page.screenshot({ path: `qa/member-redesign/shots/dropdown-${tag}-${w}.png` });
  // Dropdown surface is the light raised colour; the map/markers are not.
  const { data, info } = await sharp(shot)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let covered = 0;
  for (const p of geo.opts) {
    const i = (info.width * p.y + p.x) * info.channels;
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    if (!(r > 235 && g > 235 && b > 230)) covered++;
  }
  const opt = page.getByRole("option").nth(1);
  const name = (await opt.textContent())?.trim();
  await opt.click();
  await page.waitForTimeout(400);
  const selected = (await page.getByRole("combobox").first().textContent())?.trim();
  const before = await page.evaluate(
    () => document.querySelector(".leaflet-map-pane").style.transform,
  );
  const box = await page.locator(".leaflet-container").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 80, box.y + box.height / 2 - 30, { steps: 6 });
  await page.mouse.up();
  const after = await page.evaluate(
    () => document.querySelector(".leaflet-map-pane").style.transform,
  );
  const overflowX = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  const r = {
    tag,
    w,
    optionsOverMap: geo.overlap,
    covered,
    selected: selected === name,
    mapPansAfter: before !== after,
    overflowX,
    errors: errors.slice(0, 2),
  };
  if (covered || !r.selected || !r.mapPansAfter || overflowX) failed = true;
  console.log(JSON.stringify(r));
  await page.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
