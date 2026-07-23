import { chromium } from "playwright";

async function main() {
  const baseUrl = process.argv[2] || "https://pakloginpak.web.id";

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  page.on("console", msg => console.log("CONSOLE:", msg.type(), msg.text()));
  page.on("pageerror", err => console.log("PAGE ERROR:", err.message));
  page.on("response", resp => {
    if (!resp.ok() && resp.status() >= 400) {
      console.log("HTTP ERROR:", resp.status(), resp.url().substring(0, 100));
    }
  });
  page.on("requestfailed", req => console.log("REQUEST FAILED:", req.url().substring(0, 100), req.failure()?.errorText));

  await page.goto(new URL("/merch", baseUrl).toString(), { waitUntil: "networkidle" });
  console.log("Page loaded");
  console.log("URL:", page.url());

  const cardCount = await page.locator('[aria-label*="ringkasan"]').count();
  console.log("Card count:", cardCount);

  if (cardCount === 0) {
    console.log("Body:", await page.evaluate(() => document.body.innerHTML.substring(0, 2000)));
    await browser.close();
    return;
  }

  // Click first card
  console.log("Clicking first card...");
  try {
    await page.locator('[aria-label*="ringkasan"]').first().click({ timeout: 5000 });
  } catch (e) {
    console.log("Click failed:", e.message);
  }

  await page.waitForTimeout(3000);

  const dialogCount = await page.locator('[role="dialog"]').count();
  console.log("Dialog count:", dialogCount);
  console.log("URL after click:", page.url());

  if (dialogCount > 0) {
    const dialogHtml = await page.locator('[role="dialog"]').first().innerHTML();
    console.log("Dialog HTML (first 500):", dialogHtml.substring(0, 500));
    const vis = await page.locator('[role="dialog"]').first().evaluate(el => {
      const s = getComputedStyle(el);
      return { display: s.display, visibility: s.visibility, opacity: s.opacity, zIndex: s.zIndex };
    });
    console.log("Dialog visibility:", vis);
  } else {
    // Check for any dialog-like elements
    const allDialogs = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('[data-state="open"], [role="dialog"], [data-radix-dialog]')).map(el => ({
        tag: el.tagName,
        className: el.className.substring(0, 100),
        dataState: el.getAttribute("data-state"),
        role: el.getAttribute("role"),
        innerHTML: el.innerHTML.substring(0, 100),
      }));
    });
    console.log("All dialog elements:", JSON.stringify(allDialogs, null, 2));

    // Check if dialog exists at all
    const hasDialogInDOM = await page.evaluate(() => {
      return document.body.innerHTML.includes('role="dialog"');
    });
    console.log("Has role=dialog in HTML:", hasDialogInDOM);

    // Check console errors
    console.log("Body HTML (first 2000):", await page.evaluate(() => document.body.innerHTML.substring(0, 2000)));
  }

  await browser.close();
}

main().catch(e => { console.error(e); process.exit(1); });
