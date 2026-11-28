// Before/after captures for the social-icon change. Usage: node qa/social/shoot-social.mjs <tag> <landingBase> <harnessBase> [widths...]
import { chromium } from "playwright";
const [tag, landing, harness, ...ws] = process.argv.slice(2);
const widths = ws.length ? ws.map(Number) : [390, 1440];
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
for (const w of widths) {
  const page = await browser.newPage({ viewport: { width: w, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 100)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 100)));
  await page.goto(landing, { waitUntil: "networkidle" });
  await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } });
  await page.waitForTimeout(1200);
  const closing = await page.$(".plp-closing-login");
  const cta = await page.$('[data-plp-button="join"]');
  const block = await page.evaluateHandle(() => document.querySelector('[data-plp-button="join"]')?.closest("section") ?? document.querySelector("footer"));
  if (block) await block.asElement()?.screenshot({ path: `qa/social/shots/landing-closing-${tag}-${w}.png` }).catch(() => {});
  await page.locator("footer").screenshot({ path: `qa/social/shots/footer-${tag}-${w}.png` });
  const footer = await page.evaluate(() => [...document.querySelectorAll(".plp-public-footer-social a")].map((a) => ({ label: a.getAttribute("aria-label") ?? a.textContent.trim(), href: a.href, svg: !!a.querySelector("svg"), h: Math.round(a.getBoundingClientRect().height), wd: Math.round(a.getBoundingClientRect().width) })));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  const hp = await browser.newPage({ viewport: { width: w, height: 900 } });
  await hp.goto(`${harness}/?state=verified&path=/home`, { waitUntil: "networkidle" });
  await hp.waitForTimeout(800);
  const sec = hp.locator("section", { hasText: "Tetap terhubung" });
  await sec.screenshot({ path: `qa/social/shots/home-social-${tag}-${w}.png` });
  const home = await sec.evaluate((s) => [...s.querySelectorAll("a")].map((a) => ({ label: a.getAttribute("aria-label") ?? a.textContent.trim(), href: a.getAttribute("href"), svg: !!a.querySelector("svg"), h: Math.round(a.getBoundingClientRect().height), wd: Math.round(a.getBoundingClientRect().width) })));
  const homeOverflow = await hp.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  console.log(JSON.stringify({ tag, w, closingLogin: !!closing, joinCta: !!cta, overflow, homeOverflow, footer, home, errors: errors.slice(0, 2) }));
  await page.close(); await hp.close();
}
await browser.close();
