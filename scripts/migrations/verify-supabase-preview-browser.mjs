import assert from "node:assert/strict";
import { chromium } from "playwright";

const preview = process.env.PLP_MIGRATION_PREVIEW_URL;
assert.match(
  preview ?? "",
  /^https:\/\/teamsplitterplp-[a-z0-9]+-masjaaks-projects\.vercel\.app$/,
  "An explicit isolated migration preview is required",
);
const devHost = "rlbyswuwtbhssbicgeao.supabase.co";
const productionHost = (host) =>
  host === "pakloginpak.web.id" ||
  host.endsWith(".pakloginpak.web.id") ||
  host.startsWith("mellow-ermine-742.") ||
  (host.endsWith(".supabase.co") && host !== devHost);

const browser = await chromium.launch();
const context = await browser.newContext();
let productionAttempts = 0;
let blockedMutations = 0;
await context.route("**/*", async (route) => {
  const host = new URL(route.request().url()).hostname;
  if (productionHost(host)) {
    productionAttempts++;
    return route.abort();
  }
  if (host === devHost && !["GET", "HEAD", "OPTIONS"].includes(route.request().method())) {
    blockedMutations++;
    return route.abort();
  }
  await route.continue();
});
await context.routeWebSocket("**/*", (socket) => {
  if (productionHost(new URL(socket.url()).hostname)) {
    productionAttempts++;
    socket.close();
    return;
  }
  const server = socket.connectToServer();
  socket.onMessage((message) => {
    let operation;
    try {
      operation = JSON.parse(String(message)).type;
    } catch {
      /* Non-JSON protocol frames remain opaque. */
    }
    if (["Mutation", "Action"].includes(operation)) {
      blockedMutations++;
      return;
    }
    server.send(message);
  });
  server.onMessage((message) => socket.send(message));
});
await context.addInitScript(() => {
  window.__plpCspBlockedHosts = [];
  addEventListener("securitypolicyviolation", (event) => {
    try {
      window.__plpCspBlockedHosts.push(new URL(event.blockedURI).hostname);
    } catch {
      /* Inline policy events have no host. */
    }
  });
});
const results = [];
try {
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 390, height: 844 },
  ]) {
    const page = await context.newPage();
    await page.setViewportSize(viewport);
    const dataResponses = [];
    page.on("response", async (response) => {
      const url = new URL(response.url());
      if (url.hostname === devHost && url.pathname === "/rest/v1/plp_public_tournament_cards_v1") {
        let rows = null;
        try {
          const body = await response.json();
          if (Array.isArray(body)) rows = body.length;
        } catch {
          /* Failure is recorded by the status and missing row count. */
        }
        dataResponses.push({ status: response.status(), rows });
      }
    });
    await page.goto(preview + "/turnamen", { waitUntil: "domcontentloaded", timeout: 30000 });
    await page
      .waitForFunction(
        () =>
          document.querySelector(".page-frame .soft-card .truncate") ||
          document.querySelector(".page-frame [role=alert]"),
        undefined,
        { timeout: 15000 },
      )
      .catch(() => {});
    const cards = await page.locator(".page-frame .soft-card .truncate").count();
    assert.equal(await page.evaluate(() => window.innerWidth), viewport.width);
    const cspDenied = await page.evaluate(
      (host) => window.__plpCspBlockedHosts.includes(host),
      devHost,
    );
    results.push({ width: viewport.width, cards, cspDenied, dataResponses });
    await page.close();
  }
  assert.equal(productionAttempts, 0, "Preview attempted a production backend");
  assert.equal(blockedMutations, 0, "Public read journey attempted a write");
  assert.ok(
    results.every(
      (row) =>
        row.cards === 8 &&
        !row.cspDenied &&
        row.dataResponses.some((r) => r.status === 200 && r.rows === 8),
    ),
    "Public tournament cards must render from real DEV persistence at both widths",
  );
  console.log(
    JSON.stringify({
      status: "PASS",
      environment: "migration preview + Supabase DEV",
      productionAttempts,
      blockedMutations,
      results,
    }),
  );
} catch (error) {
  console.error(
    JSON.stringify({
      status: "FAIL",
      code: error.code ?? error.name,
      productionAttempts,
      blockedMutations,
      results,
    }),
  );
  process.exitCode = 1;
} finally {
  await context.close();
  await browser.close();
}
