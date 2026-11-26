#!/usr/bin/env node
// Authenticated admin browser crawl: logs in through the real /admin form, visits every
// admin route, and records Convex requests, page errors and the rendered state.
// Usage: PLP_BASE_URL=... PLP_ADMIN_USERNAME=... PLP_ADMIN_PASSWORD=... node scripts/e2e/admin-supabase-crawl.mjs
import { chromium } from "playwright";
import { readdirSync } from "node:fs";

const base = process.env.PLP_BASE_URL ?? "http://localhost:5199";
const username = process.env.PLP_ADMIN_USERNAME;
const password = process.env.PLP_ADMIN_PASSWORD;
if (!username || !password)
  throw new Error("PLP_ADMIN_USERNAME and PLP_ADMIN_PASSWORD are required");

// Static admin routes from the file router; parameterised routes are skipped.
const routes = readdirSync(new URL("../../src/routes/", import.meta.url))
  .filter((f) => /^admin(_\.|\.tsx$)/.test(f) && !f.includes("$") && !f.includes("recovery"))
  .map((f) =>
    f === "admin.tsx"
      ? "/admin"
      : "/admin/" +
        f
          .slice("admin_.".length, -".tsx".length)
          .replace(/\.index$/, "")
          .replaceAll(".", "/"),
  )
  .sort();

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage();
const convexRequests = [];
const pageErrors = [];
const runtimeErrors = [];
let runtimeCalls = 0;
page.on("response", async (r) => {
  if (!r.url().includes("/functions/v1/plp-runtime") || r.request().method() !== "POST") return;
  runtimeCalls++;
  const body = await r.json().catch(() => null);
  if (body?.status === "error") {
    const path = JSON.parse(r.request().postData() ?? "{}").path;
    runtimeErrors.push(`${path}: ${String(body.errorMessage).slice(0, 90)}`);
  }
});
page.on("request", (r) => /convex\.(cloud|site)/.test(r.url()) && convexRequests.push(r.url()));
page.on("pageerror", (e) => pageErrors.push(e.message));

await page.goto(base + "/admin");
await page.getByPlaceholder("Username").fill(username);
await page.getByPlaceholder("Password").first().fill(password);
await page.locator('button[type="submit"]').click();
await page.waitForTimeout(4000);

const rows = [];
for (const route of routes) {
  convexRequests.length = 0;
  pageErrors.length = 0;
  runtimeErrors.length = 0;
  runtimeCalls = 0;
  await page.goto(base + route, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(Number(process.env.PLP_SETTLE_MS ?? 3500));
  const text = (await page.locator("main, body").first().innerText()).replace(/\s+/g, " ");
  const state = /Modul sedang dipindahkan/.test(text)
    ? "PENDING_NOTICE"
    : /Terjadi kesalahan|Something went wrong|lagi ada kendala|gagal dimuat/i.test(text)
      ? "ERROR_BOUNDARY"
      : /Masuk Dashboard/.test(text) && !/MAIN MENU/.test(text)
        ? "LOGIN_FORM"
        : "RENDERED";
  rows.push({
    route,
    state,
    convex: convexRequests.length,
    runtime: runtimeCalls,
    runtimeErrors: [...new Set(runtimeErrors)].join(" ; ").slice(0, 300),
    errors: pageErrors.slice(0, 2).join(" | ").slice(0, 160),
  });
}
await browser.close();
console.table(rows);
const bad = rows.filter(
  (r) =>
    r.runtimeErrors ||
    r.convex > 0 ||
    r.state === "ERROR_BOUNDARY" ||
    r.state === "LOGIN_FORM" ||
    r.errors,
);
process.exit(bad.length ? 1 : 0);
