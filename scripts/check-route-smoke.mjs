#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  CRITICAL_ROUTES,
  evaluateRouteHealth,
  formatConsoleArguments,
  isFailedResourceEvent,
  redactDiagnostic,
} from "./route-smoke-lib.mjs";

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function waitForUrl(url, label, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (response.ok) return response;
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await delay(200);
  }
  throw new Error(
    `${label} did not become ready: ${lastError instanceof Error ? lastError.message : lastError}`,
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
  const ready = new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  return {
    ready,
    onEvent(listener) {
      listeners.add(listener);
    },
    async send(method, params = {}) {
      await ready;
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
    close() {
      socket.close();
    },
  };
}

async function inspectRoute(debugPort, baseUrl, route) {
  const localPreview = ["127.0.0.1", "localhost", "::1"].includes(new URL(baseUrl).hostname);
  const targetResponse = await fetch(
    `http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent("about:blank")}`,
    { method: "PUT" },
  );
  if (!targetResponse.ok) throw new Error(`${route}: Chrome could not create a page target`);
  const target = await targetResponse.json();
  const cdp = createCdpClient(target.webSocketDebuggerUrl);
  const events = [];
  const requestUrls = new Map();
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
      if (params.type === "Document") documentCount += 1;
    }
    if (method === "Log.entryAdded" && params.entry.level === "error") {
      events.push(`browser error: ${params.entry.text}`);
    }
    if (method === "Network.loadingFailed" && isFailedResourceEvent(params)) {
      events.push(
        `failed resource: ${params.errorText} ${requestUrls.get(params.requestId) ?? "unknown URL"}`,
      );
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
    if (route.includes("source=pwa")) {
      await cdp.send("Emulation.setEmulatedMedia", {
        media: "screen",
        features: [{ name: "display-mode", value: "standalone" }],
      });
    }
    await cdp.send("Page.navigate", { url: new URL(route, baseUrl).toString() });
    const deadline = Date.now() + 20000;
    let state = { text: "", hydrated: false, url: "", bodyWidth: 0, bodyHeight: 0 };
    let routeReady = false;
    while (Date.now() < deadline) {
      if (loadFinished) {
        const evaluation = await cdp.send("Runtime.evaluate", {
          expression: `JSON.stringify({url: location.href, text: document.body?.innerText ?? "", bodyWidth: document.body?.getBoundingClientRect().width ?? 0, bodyHeight: document.body?.getBoundingClientRect().height ?? 0, hydrated: document.documentElement?.dataset?.plpHydrated === "true" || document.body?.dataset?.plpHydrated === "true" || Boolean(document.querySelector('[data-plp-hydrated="true"]'))})`,
          returnByValue: true,
        });
        state = JSON.parse(
          evaluation.result?.value ??
            '{"text":"","hydrated":false,"url":"","bodyWidth":0,"bodyHeight":0}',
        );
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
    if (route.startsWith("/app-launch")) await delay(1000);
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
        failedRequests: events.filter((event) => event.startsWith("failed")).map(redactDiagnostic),
        reactHydrationErrors: events
          .filter((event) => /#418|hydrat/i.test(event))
          .map(redactDiagnostic),
        bodyDimensions: { width: state.bodyWidth, height: state.bodyHeight },
        callbackTerminalState: route.startsWith("/auth-callback") ? callbackTerminalState : null,
      },
    };
  } finally {
    cdp.close();
    await fetch(`http://127.0.0.1:${debugPort}/json/close/${target.id}`).catch(() => undefined);
  }
}

const chrome = CHROME_CANDIDATES.find((candidate) => existsSync(candidate));
if (!chrome) {
  console.error(
    "❌ route smoke requires Chrome or Chromium; set CHROME_PATH if it is installed elsewhere.",
  );
  process.exit(1);
}

const previewPort = process.env.PLP_SMOKE_BASE_URL ? null : await getFreePort();
const baseUrl = process.env.PLP_SMOKE_BASE_URL ?? `http://127.0.0.1:${previewPort}`;
const debugPort = await getFreePort();
const userDataDir = join(tmpdir(), `plp-release-smoke-${process.pid}`);
let preview;
let browser;

try {
  if (previewPort) {
    preview = spawn(
      "npm",
      ["run", "preview", "--", "--host", "127.0.0.1", "--port", String(previewPort)],
      {
        cwd: process.cwd(),
        stdio: ["ignore", "pipe", "pipe"],
        detached: process.platform !== "win32",
      },
    );
    await waitForUrl(baseUrl, "production preview");
  } else {
    await waitForUrl(baseUrl, "configured smoke target");
  }

  browser = spawn(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--disable-background-networking",
      "--disable-component-update",
      "--no-first-run",
      "--no-default-browser-check",
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  await waitForUrl(`http://127.0.0.1:${debugPort}/json/version`, "Chrome DevTools");

  const failures = [];
  for (const route of CRITICAL_ROUTES) {
    try {
      const result = await inspectRoute(debugPort, baseUrl, route);
      console.log(`🧭 ${JSON.stringify(result.report)}`);
      if (result.failures.length) failures.push(...result.failures);
      else console.log(`✅ ${route} rendered, hydrated, and stayed runtime-clean`);
    } catch (error) {
      failures.push(`${route}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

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
