#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import {
  assertNoProductionEndpointsInBuild,
  createOfflineRouteSmokeViteConfig,
} from "./route-smoke-build-lib.mjs";
import {
  isApprovedSmokeRequest,
  isPlaywrightManagedBrowserPath,
  verifyRouteSmokeIsolation,
} from "./route-smoke-isolation.mjs";
import {
  CRITICAL_ROUTES,
  evaluateRouteHealth,
  formatConsoleArguments,
  isFailedResourceEvent,
  redactDiagnostic,
  readRouteSmokeDocument,
  routeSmokeChildEnvironment,
  waitForUrl,
  withTimeout,
} from "./route-smoke-lib.mjs";

const ROUTE_SMOKE_MODE = "offline-fixture";

function findPlaywrightBrowser() {
  const cacheRoot = join(homedir(), "Library", "Caches", "ms-playwright");
  if (!existsSync(cacheRoot)) return undefined;
  const revisions = readdirSync(cacheRoot)
    .map((entry) => entry.match(/^chromium(?:_headless_shell)?-(\d+)$/))
    .filter(Boolean)
    .sort((left, right) => Number(right[1]) - Number(left[1]));
  const candidates = [];
  for (const [, revision] of revisions) {
    candidates.push(
      join(
        cacheRoot,
        `chromium_headless_shell-${revision}`,
        "chrome-headless-shell-mac-x64",
        "chrome-headless-shell",
      ),
      join(
        cacheRoot,
        `chromium-${revision}`,
        "chrome-mac-x64",
        "Google Chrome for Testing.app",
        "Contents",
        "MacOS",
        "Google Chrome for Testing",
      ),
    );
  }
  candidates.push(chromium.executablePath());
  return candidates.find(
    (candidate) => existsSync(candidate) && isPlaywrightManagedBrowserPath(candidate, cacheRoot),
  );
}

function createCdpClient(webSocketUrl) {
  const socket = new WebSocket(webSocketUrl);
  const pending = new Map();
  const listeners = new Set();
  let nextId = 1;
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id) {
      const request = pending.get(message.id);
      if (!request) return;
      pending.delete(message.id);
      if (message.error) request.reject(new Error(message.error.message));
      else request.resolve(message.result);
      return;
    }
    for (const listener of listeners) listener(message);
  });
  const ready = withTimeout(
    new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener(
        "error",
        () => reject(new Error("Chrome DevTools websocket failed")),
        {
          once: true,
        },
      );
    }),
    10000,
    "Chrome DevTools websocket did not open",
  );
  socket.addEventListener("close", () => {
    for (const request of pending.values())
      request.reject(new Error("Chrome DevTools websocket closed"));
    pending.clear();
  });
  return {
    ready,
    onEvent(listener) {
      listeners.add(listener);
    },
    async send(method, params = {}) {
      await ready;
      const id = nextId++;
      const response = new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
      });
      try {
        socket.send(JSON.stringify({ id, method, params }));
        return await withTimeout(
          response,
          30000,
          `Chrome DevTools command ${method} did not respond`,
        );
      } finally {
        pending.delete(id);
      }
    },
    close() {
      socket.close();
    },
  };
}

async function inspectRoute(debugPort, previewPort, baseUrl, route) {
  const localPreview = true;
  const targetResponse = await fetch(
    `http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent("about:blank")}`,
    { method: "PUT" },
  );
  if (!targetResponse.ok) throw new Error(`${route}: Chrome could not create a page target`);
  const target = await targetResponse.json();
  const cdp = createCdpClient(target.webSocketDebuggerUrl);
  const events = [];
  const requestUrls = new Map();
  const reportedBlockedRequests = new Set();
  const reportedExternalHints = new Set();
  const noteBlockedRequest = (requestId, rawUrl) => {
    if (reportedBlockedRequests.has(requestId)) return;
    reportedBlockedRequests.add(requestId);
    let origin = "unparseable destination";
    try {
      origin = new URL(rawUrl).origin;
    } catch {
      // Keep diagnostics useful without printing an opaque URL payload.
    }
    events.push(`blocked external browser request: ${origin}`);
  };
  const redirectChain = [];
  const loadingMessages = new Set();
  let navigationCount = 0;
  let spaNavigationCount = 0;
  let lastNavigationUrl = "";
  let documentCount = 0;
  let loadFinished = false;
  const recordNavigation = (url, kind) => {
    if (url === lastNavigationUrl) return;
    lastNavigationUrl = url;
    navigationCount += 1;
    redirectChain.push(url);
    if (kind === "spa") spaNavigationCount += 1;
  };
  cdp.onEvent(({ method, params }) => {
    if (method === "Fetch.requestPaused") {
      if (isApprovedSmokeRequest(params.request.url, previewPort)) {
        void cdp
          .send("Fetch.continueRequest", { requestId: params.requestId })
          .catch((error) =>
            events.push(`failed to continue approved local request: ${error.message}`),
          );
      } else {
        noteBlockedRequest(params.requestId, params.request.url);
        void cdp
          .send("Fetch.failRequest", {
            requestId: params.requestId,
            errorReason: "BlockedByClient",
          })
          .catch((error) =>
            events.push(`failed to block external browser request: ${error.message}`),
          );
      }
    }
    if (method === "Page.loadEventFired") loadFinished = true;
    if (method === "Page.frameNavigated" && !params.frame.parentId) {
      recordNavigation(params.frame.url, "document");
    }
    if (method === "Page.navigatedWithinDocument") recordNavigation(params.url, "spa");
    if (method === "Runtime.consoleAPICalled" && params.type === "error") {
      events.push(`console.error: ${formatConsoleArguments(params.args)}`);
    }
    if (method === "Runtime.exceptionThrown") {
      events.push(
        `uncaught page error: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`,
      );
    }
    if (method === "Network.requestWillBeSent") {
      requestUrls.set(params.requestId, params.request.url);
      if (!isApprovedSmokeRequest(params.request.url, previewPort)) {
        noteBlockedRequest(params.requestId, params.request.url);
      }
      if (params.type === "Document") documentCount += 1;
    }
    if (method === "Network.webSocketCreated" && !isApprovedSmokeRequest(params.url, previewPort)) {
      noteBlockedRequest(params.requestId ?? params.url, params.url);
    }
    if (method === "Log.entryAdded" && params.entry.level === "error") {
      events.push(`browser error: ${params.entry.text}`);
    }
    if (method === "Network.loadingFailed" && isFailedResourceEvent(params)) {
      const failedUrl = requestUrls.get(params.requestId) ?? "unknown URL";
      let safeDestination = "unknown destination";
      try {
        safeDestination = isApprovedSmokeRequest(failedUrl, previewPort)
          ? redactDiagnostic(failedUrl)
          : new URL(failedUrl).origin;
      } catch {
        // Do not echo an unparseable URL into CI or terminal output.
      }
      events.push(`failed resource: ${params.errorText} ${safeDestination}`);
    }
    if (
      method === "Network.responseReceived" &&
      params.response.status >= 400 &&
      /convex\.cloud|convex\.site/.test(params.response.url)
    ) {
      events.push(`failed Convex request: HTTP ${params.response.status} ${params.response.url}`);
    }
    if (method === "Network.webSocketFrameReceived") {
      const payload = params.response?.payloadData ?? "";
      if (/Function not found|ConvexError|ArgumentValidationError|Server Error/i.test(payload)) {
        events.push(`failed Convex websocket response: ${payload.slice(0, 500)}`);
      }
    }
  });

  try {
    await Promise.all([
      cdp.send("Page.enable"),
      cdp.send("Runtime.enable"),
      cdp.send("Network.enable"),
      cdp.send("Log.enable"),
      cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] }),
    ]);
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `
        window.__plpSmokeServiceWorkerUnregisterCount = 0;
        window.__plpSmokeCacheDeleteCount = 0;
        if (globalThis.ServiceWorkerRegistration) {
          const originalUnregister = ServiceWorkerRegistration.prototype.unregister;
          ServiceWorkerRegistration.prototype.unregister = function (...args) {
            window.__plpSmokeServiceWorkerUnregisterCount += 1;
            return originalUnregister.apply(this, args);
          };
        }
        if (globalThis.CacheStorage) {
          const originalDelete = CacheStorage.prototype.delete;
          CacheStorage.prototype.delete = function (...args) {
            window.__plpSmokeCacheDeleteCount += 1;
            return originalDelete.apply(this, args);
          };
        }
      `,
    });
    const mediaFeatures = [{ name: "prefers-reduced-motion", value: "reduce" }];
    if (route.includes("source=pwa")) {
      mediaFeatures.push({ name: "display-mode", value: "standalone" });
    }
    await cdp.send("Emulation.setEmulatedMedia", { media: "screen", features: mediaFeatures });
    await cdp.send("Page.navigate", { url: new URL(route, baseUrl).toString() });
    const deadline = Date.now() + 20000;
    let state = {
      text: "",
      hydrated: false,
      url: "",
      bodyWidth: 0,
      bodyHeight: 0,
      routeSmokeMode: null,
      loadingScreens: [],
      externalNetworkHints: [],
    };
    let routeReady = false;
    let routeModeFailureReported = false;
    while (Date.now() < deadline) {
      if (loadFinished) {
        state = await readRouteSmokeDocument(cdp);
        if (state.routeSmokeMode !== ROUTE_SMOKE_MODE && !routeModeFailureReported) {
          events.push(
            `offline route-smoke fixture mode missing: ${state.routeSmokeMode ?? "none"}`,
          );
          routeModeFailureReported = true;
        }
        for (const hint of state.externalNetworkHints ?? []) {
          if (isApprovedSmokeRequest(hint, previewPort)) continue;
          let origin = "unparseable destination";
          try {
            origin = new URL(hint).origin;
          } catch {
            // Keep diagnostics useful without printing an opaque URL payload.
          }
          if (!reportedExternalHints.has(origin)) {
            reportedExternalHints.add(origin);
            events.push(`blocked external browser preconnect hint: ${origin}`);
          }
        }
        for (const message of [
          "Menyelesaikan login...",
          "Menghubungkan akun ke aplikasi PLP...",
          "Memeriksa data member...",
        ]) {
          if (state.text.includes(message)) loadingMessages.add(message);
        }
        const launchReady =
          !route.startsWith("/app-launch") ||
          new URL(state.url).pathname === "/sign-in" ||
          (localPreview && state.text.includes("Menyiapkan aplikasi PLP..."));
        const callbackReady =
          !route.startsWith("/auth-callback") ||
          new URL(state.url).pathname !== "/auth-callback" ||
          state.text.includes("Login belum berhasil diselesaikan.") ||
          state.text.includes("Login melalui akun tersebut gagal.");
        if (state.hydrated && state.text.trim() && launchReady && callbackReady) {
          routeReady = true;
          break;
        }
      }
      await delay(200);
    }
    await delay(1200);
    state = await readRouteSmokeDocument(cdp);
    if (state.routeSmokeMode !== ROUTE_SMOKE_MODE && !routeModeFailureReported) {
      events.push(`offline route-smoke fixture mode missing: ${state.routeSmokeMode ?? "none"}`);
    }
    for (const hint of state.externalNetworkHints ?? []) {
      if (isApprovedSmokeRequest(hint, previewPort)) continue;
      let origin = "unparseable destination";
      try {
        origin = new URL(hint).origin;
      } catch {
        // Keep diagnostics useful without printing an opaque URL payload.
      }
      if (!reportedExternalHints.has(origin)) {
        reportedExternalHints.add(origin);
        events.push(`blocked external browser preconnect hint: ${origin}`);
      }
    }
    if (process.env.PLP_SMOKE_SCREENSHOT_DIR) {
      const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
      const name = route.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "root";
      writeFileSync(join(process.env.PLP_SMOKE_SCREENSHOT_DIR, `${name}.png`), Buffer.from(data, "base64"));
    }
    const browserState = await cdp.send("Runtime.evaluate", {
      expression: `(async () => JSON.stringify({
        finalUrl: location.href,
        serviceWorkerRegistered: "serviceWorker" in navigator
          ? (await navigator.serviceWorker.getRegistrations()).length > 0
          : false,
        serviceWorkerUnregisterCount: window.__plpSmokeServiceWorkerUnregisterCount ?? 0,
        cacheDeleteCount: window.__plpSmokeCacheDeleteCount ?? 0
      }))()`,
      awaitPromise: true,
      returnByValue: true,
    });
    const finalState = JSON.parse(browserState.result?.value ?? "{}");
    const timedOutWaiting =
      !routeReady &&
      route.startsWith("/auth-callback") &&
      new URL(state.url).pathname === "/auth-callback" &&
      loadingMessages.size > 0;
    const finalPath = finalState.finalUrl ? new URL(finalState.finalUrl).pathname : null;
    const callbackTerminalState = state.text.includes("Login melalui akun tersebut gagal.")
      ? "provider_failure"
      : state.text.includes("Login belum berhasil diselesaikan.")
        ? "terminal_error"
        : finalPath !== "/auth-callback"
          ? "redirected"
          : state.text.includes("Sesi login belum berhasil dimuat.")
            ? "root_auth_error"
            : loadingMessages.size > 0
              ? "loading"
              : "unknown";
    const failures = evaluateRouteHealth({
      route,
      ...state,
      ...finalState,
      events,
      navigationCount,
      documentCount,
      timedOutWaiting,
      callbackTerminalState: route.startsWith("/auth-callback") ? callbackTerminalState : undefined,
      requireLaunchDestination: !localPreview,
    });
    return {
      failures,
      report: {
        initialRoute: route,
        redirectChain: redirectChain.map(redactDiagnostic),
        documentNavigationCount: documentCount,
        spaNavigationCount,
        finalUrl: finalState.finalUrl,
        loadingMessages: [...loadingMessages],
        firstConsoleError: events.find((event) => event.startsWith("console.error"))
          ? redactDiagnostic(events.find((event) => event.startsWith("console.error")))
          : null,
        pageErrors: events.filter((event) => event.includes("page error")).map(redactDiagnostic),
        failedRequests: events
          .filter((event) => event.startsWith("failed") || event.startsWith("blocked"))
          .map(redactDiagnostic),
        reactHydrationErrors: events
          .filter((event) => /#418|hydrat/i.test(event))
          .map(redactDiagnostic),
        bodyDimensions: { width: state.bodyWidth, height: state.bodyHeight },
        hydrated: state.hydrated,
        routeSmokeMode: state.routeSmokeMode,
        loadingScreens: state.loadingScreens,
        unexpectedExternalAttempts: events.filter((event) =>
          event.startsWith("blocked external browser request"),
        ).length,
        callbackTerminalState: route.startsWith("/auth-callback") ? callbackTerminalState : null,
      },
    };
  } finally {
    cdp.close();
    await fetch(`http://127.0.0.1:${debugPort}/json/close/${target.id}`).catch(() => undefined);
  }
}

async function verifyBrowserNetworkGuard(debugPort) {
  const httpProbe = "http://203.0.113.1:443/__plp_route_smoke_http_probe__";
  const webSocketProbe = "ws://203.0.113.1:443/__plp_route_smoke_websocket_probe__";
  const targetResponse = await fetch(
    `http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent("about:blank")}`,
    { method: "PUT" },
  );
  if (!targetResponse.ok)
    throw new Error("BLOCKED: Chrome could not create an isolation probe page");
  const target = await targetResponse.json();
  const cdp = createCdpClient(target.webSocketDebuggerUrl);
  const blockedByFetch = new Set();
  const webSocketRequestIds = new Set();
  const enforcementErrors = [];
  const enforcementCommands = [];
  let resolveGuardProven;
  const guardProven = new Promise((resolve) => {
    resolveGuardProven = resolve;
  });
  const checkGuardProven = () => {
    if (
      blockedByFetch.has("HTTP") &&
      (blockedByFetch.has("WebSocket") || webSocketRequestIds.size > 0)
    ) {
      resolveGuardProven();
    }
  };

  cdp.onEvent(({ method, params }) => {
    if (method === "Fetch.requestPaused") {
      const probeKind =
        params.request.url === httpProbe
          ? "HTTP"
          : params.request.url === webSocketProbe
            ? "WebSocket"
            : undefined;
      if (probeKind) blockedByFetch.add(probeKind);
      else enforcementErrors.push("browser interception paused an unexpected isolation-probe URL");
      enforcementCommands.push(
        cdp
          .send("Fetch.failRequest", {
            requestId: params.requestId,
            errorReason: "BlockedByClient",
          })
          .catch((error) =>
            enforcementErrors.push(`browser request block failed: ${error.message}`),
          ),
      );
      checkGuardProven();
    }
    if (method === "Network.webSocketCreated" && params.url === webSocketProbe) {
      webSocketRequestIds.add(params.requestId);
      checkGuardProven();
    }
  });

  try {
    await Promise.all([
      cdp.send("Page.enable"),
      cdp.send("Runtime.enable"),
      cdp.send("Network.enable"),
      cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] }),
    ]);
    const websocketEvaluation = await cdp.send("Runtime.evaluate", {
      expression: `(() => new Promise((resolve) => { void fetch(${JSON.stringify(httpProbe)}).catch(() => {}); const socket = new WebSocket(${JSON.stringify(webSocketProbe)}); socket.addEventListener("error", () => resolve("blocked"), { once: true }); socket.addEventListener("open", () => resolve("connected"), { once: true }); setTimeout(() => resolve("timeout"), 4000); }))()`,
      awaitPromise: true,
      returnByValue: true,
    });
    const websocketOutcome = websocketEvaluation.result?.value;
    await withTimeout(
      guardProven,
      5000,
      `BLOCKED: browser did not observe both controlled probes (Fetch: ${[...blockedByFetch].join(",") || "none"}; WebSocket request observed: ${webSocketRequestIds.size > 0})`,
    );
    await Promise.all(enforcementCommands);
    if (enforcementErrors.length) throw new Error(`BLOCKED: ${enforcementErrors.join("; ")}`);
    if (websocketOutcome !== "blocked") {
      throw new Error(
        `BLOCKED: controlled WebSocket did not fail under Seatbelt (${websocketOutcome ?? "no result"})`,
      );
    }
    const webSocketBlockMethod = blockedByFetch.has("WebSocket") ? "Fetch" : "Seatbelt";
    console.log(
      `🔒 browser network isolation PASS: HTTP blocked by Fetch; WebSocket blocked by ${webSocketBlockMethod}.`,
    );
  } finally {
    cdp.close();
    await fetch(`http://127.0.0.1:${debugPort}/json/close/${target.id}`).catch(() => undefined);
  }
}

const chrome = findPlaywrightBrowser();
const isolationMarker = process.env.PLP_ROUTE_SMOKE_ISOLATION;
const routeSmokeMode = process.env.PLP_ROUTE_SMOKE_MODE;
const routeSmokeViteConfig = createOfflineRouteSmokeViteConfig(process.env, process.cwd());
const previewPort = Number(process.env.PLP_SMOKE_PREVIEW_PORT);
const debugPort = Number(process.env.PLP_SMOKE_DEBUG_PORT);
const userDataDir = process.env.PLP_SMOKE_USER_DATA_DIR;
const buildDirectory = process.env.PLP_SMOKE_BUILD_DIR;
const buildRoot = buildDirectory ? dirname(resolve(buildDirectory)) : "";
const safeUserDataDir =
  userDataDir &&
  dirname(resolve(userDataDir)) === resolve(tmpdir()) &&
  /^plp-route-smoke-profile-[A-Za-z0-9_-]+$/.test(basename(userDataDir));
const safeBuildDirectory =
  buildDirectory &&
  basename(resolve(buildDirectory)) === "dist" &&
  dirname(buildRoot) === resolve(tmpdir()) &&
  /^plp-route-smoke-build-[A-Za-z0-9_-]+$/.test(basename(buildRoot));
if (
  process.platform !== "darwin" ||
  isolationMarker !== "macos-seatbelt-loopback-v1" ||
  routeSmokeMode !== ROUTE_SMOKE_MODE ||
  !routeSmokeViteConfig ||
  process.env.PLP_SMOKE_BASE_URL ||
  !Number.isInteger(previewPort) ||
  !Number.isInteger(debugPort) ||
  previewPort === debugPort ||
  !safeUserDataDir ||
  !existsSync(userDataDir) ||
  !safeBuildDirectory ||
  !existsSync(buildDirectory)
) {
  console.error("BLOCKED: route smoke must run through the fail-closed macOS loopback sandbox.");
  process.exit(1);
}

try {
  assertNoProductionEndpointsInBuild(buildDirectory);
  console.log(
    "🧪 route-smoke artifact PASS: no known production endpoints or Clerk keys in built JavaScript.",
  );
  await verifyRouteSmokeIsolation(previewPort, debugPort);
  console.log(
    `🔒 route smoke network isolation PASS: loopback ports ${previewPort}/${debugPort}; controlled external TCP and UDP probes denied.`,
  );
} catch (error) {
  console.error(
    `BLOCKED: route smoke network isolation could not be proven: ${error instanceof Error ? error.message : error}`,
  );
  process.exit(1);
}

if (!chrome) {
  console.error(
    "BLOCKED: no Playwright-managed Chromium is installed; refusing system-browser fallbacks.",
  );
  process.exit(1);
}

const baseUrl = `http://127.0.0.1:${previewPort}`;
const childEnv = routeSmokeChildEnvironment();
const viteEntry = resolve(process.cwd(), "node_modules/vite/bin/vite.js");
let preview;
let browser;

try {
  preview = spawn(
    process.execPath,
    [
      viteEntry,
      "preview",
      "--outDir",
      buildDirectory,
      "--host",
      "127.0.0.1",
      "--port",
      String(previewPort),
      "--strictPort",
    ],
    {
      cwd: process.cwd(),
      env: childEnv,
      stdio: ["ignore", "inherit", "inherit"],
      detached: process.platform !== "win32",
    },
  );
  await waitForUrl(baseUrl, "offline route-smoke preview", 90_000, preview);

  browser = spawn(
    chrome,
    [
      "--headless=new",
      // The inherited Seatbelt is the network boundary; Chrome cannot nest a second macOS profile.
      "--no-sandbox",
      "--disable-gpu",
      "--disable-background-networking",
      "--no-proxy-server",
      "--disable-component-update",
      "--no-first-run",
      "--no-default-browser-check",
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    {
      env: {
        PATH: process.env.PATH ?? "/usr/bin:/bin",
        HOME: process.env.HOME ?? homedir(),
        TMPDIR: tmpdir(),
      },
      stdio: ["ignore", "ignore", "inherit"],
    },
  );
  await waitForUrl(`http://127.0.0.1:${debugPort}/json/version`, "Chrome DevTools", 30000, browser);
  await verifyBrowserNetworkGuard(debugPort);

  const failures = [];
  const reportTotals = {
    visited: 0,
    hydrated: 0,
    runtimeErrors: 0,
    unexpectedExternalAttempts: 0,
  };
  for (const route of CRITICAL_ROUTES) {
    try {
      const result = await inspectRoute(debugPort, previewPort, baseUrl, route);
      reportTotals.visited += 1;
      if (result.report.hydrated) reportTotals.hydrated += 1;
      reportTotals.runtimeErrors +=
        result.report.pageErrors.length + (result.report.firstConsoleError ? 1 : 0);
      reportTotals.unexpectedExternalAttempts += result.report.unexpectedExternalAttempts;
      console.log(`🧭 ${JSON.stringify(result.report)}`);
      if (result.failures.length) failures.push(...result.failures);
      else console.log(`✅ ${route} rendered, hydrated, and stayed runtime-clean`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.push(`${route}: ${message}`);
      if (message.startsWith("Chrome DevTools")) break;
    }
  }

  console.log(
    `MODE: ROUTE_SMOKE_ISOLATED / ${ROUTE_SMOKE_MODE}; ${CRITICAL_ROUTES.length}-route sweep ${reportTotals.visited}/${CRITICAL_ROUTES.length}; hydrated ${reportTotals.hydrated}/${reportTotals.visited}; runtime errors ${reportTotals.runtimeErrors}; unexpected external browser attempts ${reportTotals.unexpectedExternalAttempts}. Backend E2E is not part of this mode.`,
  );

  if (failures.length) {
    console.error("❌ browser route smoke failed:");
    for (const failure of failures) console.error(`   - ${redactDiagnostic(failure)}`);
    process.exitCode = 1;
  } else {
    console.log(`✅ browser route smoke passed for ${CRITICAL_ROUTES.length} critical routes.`);
  }
} finally {
  if (browser) {
    browser.kill("SIGTERM");
    await Promise.race([new Promise((resolve) => browser.once("exit", resolve)), delay(3000)]);
  }
  if (preview) {
    if (process.platform === "win32") preview.kill("SIGTERM");
    else {
      try {
        process.kill(-preview.pid, "SIGTERM");
      } catch {
        preview.kill("SIGTERM");
      }
    }
    await Promise.race([new Promise((resolve) => preview.once("exit", resolve)), delay(3000)]);
  }
  rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
