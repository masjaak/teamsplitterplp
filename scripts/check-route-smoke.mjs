#!/usr/bin/env node
// Smoke gate for routes that must not collapse into the global route
// fallback. Defaults to fast HTTP checks so it is reliable in local/CI
// shells. Set PLP_SMOKE_BROWSER=1 to run the same routes through headless
// Chrome and verify hydration in environments where Chrome exits cleanly.

import { existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const BASE_URL = process.env.PLP_SMOKE_BASE_URL ?? "http://localhost:8080";
const ROUTES = ["/", "/admin", "/home", "/profile", "/sign-in", "/sign-up"];
const FALLBACK_MARKERS = [
  "Halaman ini lagi ada kendala",
  "This page didn&#39;t load",
  "This page didn't load",
];

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);

function findChrome() {
  return CHROME_CANDIDATES.find((candidate) => existsSync(candidate));
}

function routeUrl(route) {
  return new URL(route, BASE_URL).toString();
}

function hasFallback(html) {
  return FALLBACK_MARKERS.some((marker) => html.includes(marker));
}

function assertHealthyDom(route, html, mode) {
  if (hasFallback(html)) {
    throw new Error(`${route} rendered the global error fallback`);
  }
  if (mode === "chrome" && !html.includes('data-plp-hydrated="true"')) {
    throw new Error(`${route} did not finish client hydration`);
  }
}

function fetchRoute(route) {
  const result = spawnSync(
    "curl",
    ["-sS", "-L", "-w", "\n__HTTP_STATUS__:%{http_code}", routeUrl(route)],
    { encoding: "utf8", timeout: 15000, maxBuffer: 8 * 1024 * 1024 },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${route} curl exited with ${result.status}: ${result.stderr.slice(0, 500)}`);
  }
  const marker = "\n__HTTP_STATUS__:";
  const markerIndex = result.stdout.lastIndexOf(marker);
  const html = markerIndex >= 0 ? result.stdout.slice(0, markerIndex) : result.stdout;
  const status = markerIndex >= 0 ? result.stdout.slice(markerIndex + marker.length).trim() : "000";
  if (!/^2\d\d$/.test(status)) {
    throw new Error(`${route} returned HTTP ${status}`);
  }
  assertHealthyDom(route, html, "http");
}

function chromeRoute(chrome, route) {
  const userDataDir = join(tmpdir(), `plp-route-smoke-${Date.now()}-${route.replace(/\W/g, "_")}`);
  const result = spawnSync(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--disable-background-networking",
      "--disable-component-update",
      "--no-first-run",
      `--user-data-dir=${userDataDir}`,
      "--virtual-time-budget=12000",
      "--dump-dom",
      routeUrl(route),
    ],
    { encoding: "utf8", timeout: 20000, maxBuffer: 8 * 1024 * 1024 },
  );
  rmSync(userDataDir, { recursive: true, force: true });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${route} Chrome exited with ${result.status}: ${result.stderr.slice(0, 500)}`);
  }
  assertHealthyDom(route, result.stdout, "chrome");
}

const browserMode = process.env.PLP_SMOKE_BROWSER === "1";
const chrome = browserMode ? findChrome() : null;
const failures = [];

if (chrome) {
  for (const route of ROUTES) {
    try {
      chromeRoute(chrome, route);
      console.log(`✅ ${route} hydrated without global fallback`);
    } catch (err) {
      failures.push(err instanceof Error ? err.message : String(err));
    }
  }
} else if (browserMode) {
  console.warn("⚠️  PLP_SMOKE_BROWSER=1 but Chrome was not found; falling back to HTTP checks.");
}

if (!chrome) {
  for (const route of ROUTES) {
    try {
      fetchRoute(route);
      console.log(`✅ ${route} returned HTTP 200 without fallback marker`);
    } catch (err) {
      failures.push(err instanceof Error ? err.message : String(err));
    }
  }
}

if (failures.length > 0) {
  console.error("❌ route smoke failed:");
  for (const failure of failures) console.error(`   - ${failure}`);
  process.exit(1);
}

console.log(
  `✅ route smoke passed for ${ROUTES.length} routes using ${chrome ? "Chrome" : "HTTP"}.`,
);
