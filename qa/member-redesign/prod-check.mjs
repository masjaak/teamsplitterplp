// Signed-out live production check. Usage: node qa/member-redesign/prod-check.mjs [base]
import { chromium } from "playwright";
const base = process.argv[2] ?? "https://pakloginpak.web.id";
const routes = ["/", "/sign-in", "/sign-up", "/distribution-map", "/map", "/home", "/admin", "/app-launch"];
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
for (const r of routes) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errs = [], hosts = {}, bad = [];
  page.on("pageerror", (e) => errs.push(e.message.slice(0, 100)));
  page.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 100)));
  page.on("response", (res) => {
    const h = new URL(res.url()).host;
    if (/openfreemap|cartocdn|convex\.cloud|supabase\.co|clerk/.test(h)) hosts[`${h} ${res.status()}`] = (hosts[`${h} ${res.status()}`] ?? 0) + 1;
    if (res.status() >= 400 && new URL(res.url()).host.endsWith("pakloginpak.web.id")) bad.push(`${res.status()} ${new URL(res.url()).pathname}`);
  });
  const resp = await page.goto(base + r, { waitUntil: "networkidle", timeout: 45000 }).catch((e) => ({ status: () => e.message.slice(0, 60) }));
  await page.waitForTimeout(3000);
  const info = await page.evaluate(() => ({
    path: location.pathname,
    title: document.title.slice(0, 40),
    overflow: document.documentElement.scrollWidth > innerWidth,
    sw: "serviceWorker" in navigator,
    attribution: document.querySelector(".leaflet-control-attribution")?.textContent?.trim().slice(0, 70) ?? null,
  }));
  console.log(JSON.stringify({ route: r, status: resp.status(), ...info, hosts, bad: bad.slice(0, 3), errors: errs.slice(0, 2) }));
  await page.close();
}
await browser.close();
