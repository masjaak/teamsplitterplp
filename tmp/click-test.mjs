import { chromium } from "playwright";
import { spawn } from "node:child_process";

async function main() {
  const baseUrl = "http://127.0.0.1:4173";

  const preview = spawn("npm", ["run", "preview", "--", "--host", "127.0.0.1", "--port", "4173"], {
    cwd: process.cwd(), stdio: "ignore", detached: true,
  });
  preview.unref();

  // Wait for server
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(baseUrl);
      if (res.ok) break;
    } catch {}
    await new Promise(r => setTimeout(r, 200));
  }

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

  page.on("console", msg => console.log("CONSOLE:", msg.type(), msg.text()));
  page.on("pageerror", err => console.log("PAGE ERROR:", err.message));

  await page.goto(new URL("/merch", baseUrl).toString(), { waitUntil: "networkidle" });
  console.log("Page loaded");

  const cardCount = await page.locator('[aria-label*="ringkasan"]').count();
  console.log("Card count:", cardCount);

  if (cardCount === 0) {
    console.log("Body:", await page.evaluate(() => document.body.innerHTML.substring(0, 1500)));
    await browser.close();
    return;
  }

  // Click first card
  try {
    await page.locator('[aria-label*="ringkasan"]').first().click({ timeout: 5000 });
  } catch (e) {
    console.log("Click failed:", e.message);
  }

  await page.waitForTimeout(3000);

  const dialogCount = await page.locator('[role="dialog"]').count();
  console.log("Dialog count:", dialogCount);

  if (dialogCount > 0) {
    const dialogHtml = await page.locator('[role="dialog"]').first().innerHTML();
    console.log("Dialog HTML (first 500):", dialogHtml.substring(0, 500));
    const vis = await page.locator('[role="dialog"]').first().evaluate(el => {
      const s = getComputedStyle(el);
      return { display: s.display, visibility: s.visibility, opacity: s.opacity, zIndex: s.zIndex, transform: s.transform };
    });
    console.log("Dialog visibility:", vis);
  } else {
    // Check if dialog exists in DOM but without role="dialog"
    const allDialogsAttrs = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('[data-state="open"], .DialogContent, [class*="dialog"], [class*="Dialog"], [aria-hidden]')).map(el => ({
        tag: el.tagName,
        id: el.id,
        className: el.className,
        dataState: el.getAttribute("data-state"),
        role: el.getAttribute("role"),
        innerHTML: el.innerHTML.substring(0, 100),
      }));
    });
    console.log("All dialog-like elements:", JSON.stringify(allDialogsAttrs, null, 2));
    console.log("Body:", await page.evaluate(() => document.body.innerHTML.substring(0, 3000)));
  }

  await browser.close();
  preview.kill();
}

main().catch(e => { console.error(e); process.exit(1); });
