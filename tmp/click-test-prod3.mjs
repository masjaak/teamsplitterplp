import { chromium } from "playwright";

async function main() {
  const baseUrl = process.argv[2] || "https://pakloginpak.web.id";

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  page.on("console", msg => console.log("CONSOLE:", msg.type(), msg.text()));
  page.on("pageerror", err => console.log("PAGE ERROR:", err.message));
  page.on("response", resp => {
    if (resp.status() >= 400) console.log("HTTP ERROR:", resp.status(), resp.url().substring(0, 120));
  });
  page.on("requestfailed", req => console.log("REQUEST FAILED:", req.url().substring(0, 120), req.failure()?.errorText));

  // Navigate
  await page.goto(new URL("/merch", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  console.log("=== After domcontentloaded ===");
  let count = await page.locator('[aria-label*="ringkasan"]').count();
  console.log("Card count:", count);
  let hasTag = await page.evaluate(() => document.body.innerHTML.includes('aria-label="Lihat'));
  console.log("Has aria-label=Lihat in HTML:", hasTag);

  await page.waitForLoadState("networkidle");
  console.log("\n=== After networkidle ===");
  count = await page.locator('[aria-label*="ringkasan"]').count();
  console.log("Card count:", count);
  hasTag = await page.evaluate(() => document.body.innerHTML.includes('aria-label="Lihat'));
  console.log("Has aria-label=Lihat in HTML:", hasTag);

  // Wait 5 more seconds
  await page.waitForTimeout(5000);
  console.log("\n=== After 5s wait ===");
  count = await page.locator('[aria-label*="ringkasan"]').count();
  console.log("Card count:", count);
  hasTag = await page.evaluate(() => document.body.innerHTML.includes('aria-label="Lihat'));
  console.log("Has aria-label=Lihat in HTML:", hasTag);
  
  if (hasTag) {
    const cardHTML = await page.evaluate(() => {
      const el = document.querySelector('[aria-label*="ringkasan"]');
      return el ? el.outerHTML : "NOT FOUND";
    });
    console.log("Card element found, HTML:", cardHTML?.substring(0, 500));
  }

  // Check total HTML length at different stages
  console.log("\nHTML length at networkidle:", (await page.evaluate(() => document.body.innerHTML.length)));
  
  // Also check if merchant content is server-side rendered
  const hasMerchShowcase = await page.evaluate(() => document.body.innerHTML.includes('merch-showcase'));
  console.log("Has merch-showcase:", hasMerchShowcase);
  const hasMerchOneProduct = await page.evaluate(() => document.body.innerHTML.includes('merch-one-product'));
  console.log("Has merch-one-product:", hasMerchOneProduct);

  await browser.close();
}

main().catch(e => { console.error(e); process.exit(1); });
