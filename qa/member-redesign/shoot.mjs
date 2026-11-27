// Usage: node qa/member-redesign/shoot.mjs <outDir> [path=/home]
import { chromium } from "playwright";
const [out = "qa/member-redesign/shots", path = "/home"] = process.argv.slice(2);
const widths = [320, 375, 390, 430, 768, 1024, 1440];
const browser = await chromium.launch();
const report = [];
for (const state of ["verified", "pending"])
  for (const w of widths) {
    const page = await browser.newPage({ viewport: { width: w, height: 844 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto(`http://localhost:5199/?state=${state}&path=${path}`);
    await page.waitForSelector(".plp-app-header");
    await page.evaluate(() => document.fonts.ready);
    const m = await page.evaluate(() => {
      const r = (s) => document.querySelector(s)?.getBoundingClientRect();
      const vis = (s) => {
        const e = document.querySelector(s);
        return !!e && getComputedStyle(e).display !== "none";
      };
      return {
        overflowX: document.documentElement.scrollWidth > innerWidth,
        header: r(".plp-app-header")?.height,
        desktopNav: vis(".plp-desktop-nav"),
        mobileNav: vis(".plp-mobile-nav"),
        akun: vis(".plp-m-account"),
        tabs: [...document.querySelectorAll(".plp-mobile-nav a")].map((a) => a.textContent.trim()),
        activeItem: r('.plp-mobile-nav a[aria-current="page"]')?.height,
        font: getComputedStyle(document.querySelector(".plp-app-brand")).fontFamily.split(",")[0],
      };
    });
    if (m.akun) {
      await page.click(".plp-m-account");
      m.akunCalls = await page.evaluate(() => window.__clerkCalls);
    }
    await page.screenshot({ path: `${out}/${path.slice(1)}-${state}-${w}.png`, fullPage: false });
    report.push({ state, w, ...m, errors });
    await page.close();
  }
await browser.close();
console.log(JSON.stringify(report, null, 1));
