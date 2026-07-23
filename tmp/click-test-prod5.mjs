import { chromium } from "playwright";

async function main() {
  const baseUrl = process.argv[2] || "https://pakloginpak.web.id";

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  // Intercept and log ALL console messages with full detail
  page.on("console", msg => {
    const args = msg.args();
    const text = args.map(a => a.toString().substring(0, 500)).join(" ");
    console.log(`CONSOLE [${msg.type()}]:`, text);
  });

  // Track ALL page errors with full detail
  const errors = [];
  page.on("pageerror", err => {
    errors.push(err);
    console.log("PAGE ERROR:", err.message);
    console.log("STACK:", err.stack?.substring(0, 1000));
  });

  // Track network failures
  page.on("requestfailed", req => {
    console.log("REQUEST FAILED:", req.url().substring(0, 120), req.failure()?.errorText);
  });

  await page.goto(new URL("/merch", baseUrl).toString(), { waitUntil: "domcontentloaded" });
  console.log("Navigated to /merch");

  // Wait for card to appear
  try {
    await page.waitForSelector('[aria-label*="ringkasan"]', { timeout: 20000 });
    console.log("Card appeared");
  } catch (e) {
    console.log("Card did not appear:", e.message);
    await browser.close();
    return;
  }

  // Before clicking, add React error boundary override to catch details
  await page.evaluate(() => {
    // Override console.error to capture React error details
    const orig = console.error;
    window.__reactErrors = [];
    console.error = function(...args) {
      window.__reactErrors.push(args.map(a => {
        try { return String(a); } catch { return "<unstringifiable>"; }
      }).join(" "));
      return orig.apply(this, args);
    };
  });

  // Click the card
  console.log("Clicking card...");
  await page.locator('[aria-label*="ringkasan"]').first().click({ timeout: 5000 });

  // Wait for React to process
  await page.waitForTimeout(2000);

  // Check for dialog
  const dialogCount = await page.locator('[role="dialog"]').count();
  console.log("Dialog count:", dialogCount);

  // Capture React errors
  const reactErrors = await page.evaluate(() => window.__reactErrors || []);
  console.log("Captured React errors:", reactErrors);

  // Check what happened to the page
  const pageState = await page.evaluate(() => {
    return {
      pathname: location.pathname,
      hasRoleDialog: document.body.innerHTML.includes('role="dialog"'),
      errorBoundaryHTML: document.querySelector('[class*="error"]')?.outerHTML?.substring(0, 500) || null,
      hasErrorUI: document.body.innerText.includes('render failed') || document.body.innerText.includes('Error'),
      bodyEnd: document.body.innerHTML.substring(Math.max(0, document.body.innerHTML.length - 1000)),
    };
  });
  console.log("Page state:", JSON.stringify(pageState, null, 2));

  // Check if error boundary was triggered
  const errorUI = await page.locator("text=render failed").count();
  console.log("'render failed' visible:", errorUI > 0);

  await browser.close();
}

main().catch(e => { console.error(e); process.exit(1); });
