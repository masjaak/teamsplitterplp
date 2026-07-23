import { chromium } from "playwright";

async function main() {
  const baseUrl = process.argv[2] || "https://pakloginpak.web.id";

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  const requests = [];
  page.on("request", req => requests.push({ url: req.url().substring(0, 150), resourceType: req.resourceType() }));
  page.on("console", msg => console.log("CONSOLE:", msg.type(), msg.text()));
  page.on("pageerror", err => console.log("PAGE ERROR:", err.message));
  page.on("response", resp => {
    if (resp.status() >= 400) console.log("HTTP ERROR:", resp.status(), resp.url().substring(0, 120));
  });
  page.on("requestfailed", req => console.log("REQUEST FAILED:", req.url().substring(0, 120), req.failure()?.errorText));

  await page.goto(new URL("/merch", baseUrl).toString(), { waitUntil: "networkidle" });
  console.log("\nURL:", page.url());
  
  // Wait additional time for any lazy data
  await page.waitForTimeout(10000);

  const body = await page.evaluate(() => document.body.innerHTML);
  console.log("\n=== FULL BODY HTML ===");
  console.log(body);
  
  // Log network requests to Convex
  console.log("\n=== CONVEX REQUESTS ===");
  const convexReqs = requests.filter(r => r.url.includes("convex") || r.url.includes("pakloginpak"));
  convexReqs.forEach(r => console.log(r.url, r.resourceType));

  await browser.close();
}

main().catch(e => { console.error(e); process.exit(1); });
