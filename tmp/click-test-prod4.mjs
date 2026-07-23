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

  await page.goto(new URL("/merch", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  console.log("Navigated to /merch");

  // Wait for card to appear (Convex data loads)
  try {
    await page.waitForSelector('[aria-label*="ringkasan"]', { timeout: 20000 });
    console.log("Card appeared");
  } catch (e) {
    console.log("Card did not appear:", e.message);
    console.log("Body:", await page.evaluate(() => document.body.innerHTML.substring(0, 3000)));
    await browser.close();
    return;
  }

  // Click the card
  console.log("Clicking card...");
  await page.locator('[aria-label*="ringkasan"]').first().click({ timeout: 5000 });

  // Wait for dialog
  await page.waitForTimeout(3000);

  const dialogCount = await page.locator('[role="dialog"]').count();
  console.log("Dialog count after click:", dialogCount);

  if (dialogCount > 0) {
    const dialogHtml = await page.locator('[role="dialog"]').first().innerHTML();
    console.log("Dialog HTML (first 500):", dialogHtml.substring(0, 500));
    const vis = await page.locator('[role="dialog"]').first().evaluate(el => {
      const s = getComputedStyle(el);
      return { display: s.display, visibility: s.visibility, opacity: s.opacity, zIndex: s.zIndex };
    });
    console.log("Dialog visibility:", vis);
  } else {
    console.log("URL after click:", page.url());
    
    // Check if dialog rendered but hidden via CSS
    const dialogAttrs = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('[role="dialog"], [data-radix-dialog], [data-state="open"], [class*="dialog"], [class*="Dialog"]')).map(el => ({
        tag: el.tagName,
        id: el.id,
        className: el.className.substring(0, 100),
        role: el.getAttribute("role"),
        dataState: el.getAttribute("data-state"),
        innerHTML: el.innerHTML.substring(0, 100),
      }));
    });
    console.log("Dialog-like elements:", JSON.stringify(dialogAttrs, null, 2));

    // Check if dialog content exists somewhere
    const hasDialogInHTML = await page.evaluate(() => document.body.innerHTML.includes("role=\"dialog\""));
    console.log("Has role=dialog in HTML:", hasDialogInHTML);
    
    // Check body around where dialog would be
    const bodyEnd = await page.evaluate(() => {
      const html = document.body.innerHTML;
      return html.substring(Math.max(0, html.length - 500));
    });
    console.log("Body end HTML:", bodyEnd);
  }

  await browser.close();
}

main().catch(e => { console.error(e); process.exit(1); });
