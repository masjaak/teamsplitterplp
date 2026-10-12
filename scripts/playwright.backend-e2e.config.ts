import { defineConfig } from "@playwright/test";
import {
  getBackendE2EEndpointConfig,
  getMissingBackendE2EFixtureVariables,
} from "./backend-e2e-isolation.mjs";

const config = getBackendE2EEndpointConfig(process.env);
const missing = getMissingBackendE2EFixtureVariables(process.env);
if (missing.length > 0) {
  throw new Error(`BLOCKED: missing ignored dev E2E variables: ${missing.join(", ")}`);
}

const baseUrl = process.env.PLP_E2E_BASE_URL;
const proxyUrl = process.env.PLP_E2E_PROXY_URL;
const proxyToken = process.env.PLP_E2E_PROXY_TOKEN;
const browserEnv: Record<string, string> = {
  PATH: process.env.PATH ?? "/usr/bin:/bin",
  TMPDIR: process.env.TMPDIR ?? "/tmp",
};
if (process.env.HOME) browserEnv.HOME = process.env.HOME;
if (process.env.PLAYWRIGHT_BROWSERS_PATH) {
  browserEnv.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH;
}
if (!baseUrl?.startsWith("http://127.0.0.1:") || !proxyUrl?.startsWith("http://127.0.0.1:")) {
  throw new Error("BLOCKED: E2E base URL and proxy must use loopback only");
}
if (!proxyToken || proxyToken.length < 32) throw new Error("BLOCKED: E2E proxy token is missing");
const chromiumPath = process.env.PLP_E2E_CHROMIUM_PATH;
if (!chromiumPath) throw new Error("BLOCKED: cached Playwright Chromium path is missing");

export default defineConfig({
  testDir: "./scripts/e2e",
  testMatch: "**/*.dev.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  reporter: "list",
  use: {
    baseURL: baseUrl,
    browserName: "chromium",
    headless: true,
    serviceWorkers: "block",
    trace: "off",
    screenshot: "off",
    video: "off",
    proxy: {
      server: proxyUrl,
      bypass: "127.0.0.1,localhost",
      username: "plp-e2e",
      password: proxyToken,
    },
    launchOptions: { env: browserEnv, executablePath: chromiumPath },
  },
  metadata: {
    mode: "BACKEND_E2E",
    convexHost: new URL(config.convexOrigin).hostname,
    convexSiteHost: new URL(config.convexSiteOrigin).hostname,
    clerkHost: new URL(config.clerkOrigin).hostname,
  },
});
