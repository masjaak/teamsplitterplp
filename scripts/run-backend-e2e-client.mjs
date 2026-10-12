import { spawn } from "node:child_process";
import { homedir, tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.PLP_E2E_PREVIEW_PORT);
const buildDirectory = process.env.PLP_E2E_BUILD_DIR;
const specPath = process.env.PLP_E2E_SPEC_PATH;
if (!Number.isInteger(port) || !buildDirectory || !specPath) {
  throw new Error("BLOCKED: backend E2E client is missing its isolated run configuration");
}

const viteCli = resolve(root, "node_modules/vite/bin/vite.js");
const playwrightCli = resolve(root, "node_modules/@playwright/test/cli.js");
const baseUrl = `http://127.0.0.1:${port}`;
const previewEnv = {
  PATH: process.env.PATH ?? "/usr/bin:/bin",
  HOME: process.env.HOME ?? homedir(),
  TMPDIR: process.env.TMPDIR ?? tmpdir(),
  PLP_ROUTE_SMOKE_MODE: "backend-e2e",
  CONVEX_DEPLOYMENT: process.env.CONVEX_DEPLOYMENT,
  VITE_CONVEX_URL: process.env.VITE_CONVEX_URL,
  VITE_CONVEX_SITE_URL: process.env.VITE_CONVEX_SITE_URL,
  VITE_CLERK_PUBLISHABLE_KEY: process.env.VITE_CLERK_PUBLISHABLE_KEY,
  CLERK_JWT_ISSUER_DOMAIN: process.env.CLERK_JWT_ISSUER_DOMAIN,
};

function spawnInherited(command, args, env) {
  return spawn(command, args, { cwd: root, env, stdio: "inherit" });
}

async function waitForPreview(preview) {
  const deadline = Date.now() + 30_000;
  let lastError;
  while (Date.now() < deadline) {
    if (preview.exitCode !== null)
      throw new Error(`E2E preview exited early (${preview.exitCode})`);
    try {
      const response = await fetch(baseUrl, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
      lastError = new Error(`preview returned HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await delay(200);
  }
  throw new Error(`E2E preview did not become ready: ${lastError}`);
}

const preview = spawnInherited(
  process.execPath,
  [
    viteCli,
    "preview",
    "--host",
    "127.0.0.1",
    "--port",
    String(port),
    "--strictPort",
    "--outDir",
    buildDirectory,
  ],
  previewEnv,
);
let playwright;
try {
  await waitForPreview(preview);
  playwright = spawnInherited(
    process.execPath,
    [
      playwrightCli,
      "test",
      "--config=scripts/playwright.backend-e2e.config.ts",
      "--reporter=line",
      "--workers=1",
      specPath,
    ],
    { ...process.env, PLP_E2E_BASE_URL: baseUrl },
  );
  const code = await new Promise((resolveExit, reject) => {
    playwright.once("error", reject);
    playwright.once("exit", (exitCode, signal) => {
      if (signal) reject(new Error(`backend E2E Playwright process exited on ${signal}`));
      else resolveExit(exitCode ?? 1);
    });
  });
  if (code !== 0) process.exitCode = code;
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  if (playwright && playwright.exitCode === null) playwright.kill("SIGTERM");
  if (preview.exitCode === null) preview.kill("SIGTERM");
}
