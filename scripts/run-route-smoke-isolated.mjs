#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { createServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { buildRouteSmokeBuildProfile, buildSeatbeltProfile } from "./route-smoke-isolation.mjs";

const SANDBOX_EXEC = "/usr/bin/sandbox-exec";
const ISOLATION_MARKER = "macos-seatbelt-loopback-v1";
const BUILD_ISOLATION_MARKER = "macos-seatbelt-loopback-build-v1";
const ROUTE_SMOKE_MODE = "offline-fixture";

function reserveLoopbackPort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

if (process.platform !== "darwin" || !existsSync(SANDBOX_EXEC)) {
  console.error(
    "BLOCKED: route smoke requires macOS sandbox-exec; no unisolated fallback is allowed.",
  );
  process.exit(1);
}

function runSandboxed(args, env, label) {
  return new Promise((resolve, reject) => {
    const child = spawn(SANDBOX_EXEC, args, {
      cwd: process.cwd(),
      env,
      stdio: "inherit",
    });
    child.once("error", (error) =>
      reject(new Error(`BLOCKED: could not start ${label}: ${error.message}`)),
    );
    child.once("exit", (code, signal) => {
      if (signal) reject(new Error(`BLOCKED: ${label} exited on ${signal}`));
      else if (code !== 0) reject(new Error(`${label} exited with code ${code}`));
      else resolve();
    });
  });
}

const previewPort = await reserveLoopbackPort();
let debugPort = await reserveLoopbackPort();
while (debugPort === previewPort) debugPort = await reserveLoopbackPort();
const userDataDirectory = mkdtempSync(join(tmpdir(), "plp-route-smoke-profile-"));
const buildRoot = mkdtempSync(join(tmpdir(), "plp-route-smoke-build-"));
const buildDirectory = join(buildRoot, "dist");
// TanStack's built server resolves external packages by walking parent node_modules.
// Keep that read-only dependency link inside the disposable build root.
symlinkSync(join(process.cwd(), "node_modules"), join(buildRoot, "node_modules"), "dir");
const baseEnv = {
  PATH: process.env.PATH ?? "/usr/bin:/bin",
  HOME: process.env.HOME ?? homedir(),
  TMPDIR: tmpdir(),
  PLP_ROUTE_SMOKE_MODE: ROUTE_SMOKE_MODE,
};
if (process.env.LANG) baseEnv.LANG = process.env.LANG;

try {
  const buildEnv = {
    ...baseEnv,
    PLP_ROUTE_SMOKE_BUILD_ISOLATION: BUILD_ISOLATION_MARKER,
  };
  await runSandboxed(
    [
      "-p",
      buildRouteSmokeBuildProfile(),
      process.execPath,
      "scripts/build-route-smoke-isolated.mjs",
      buildDirectory,
    ],
    buildEnv,
    "loopback-only route-smoke build",
  );

  const routeEnv = {
    ...baseEnv,
    PLP_ROUTE_SMOKE_ISOLATION: ISOLATION_MARKER,
    PLP_SMOKE_PREVIEW_PORT: String(previewPort),
    PLP_SMOKE_DEBUG_PORT: String(debugPort),
    PLP_SMOKE_USER_DATA_DIR: userDataDirectory,
    PLP_SMOKE_BUILD_DIR: buildDirectory,
    // Opt-in visual capture (admin regression); must live under the OS temp dir.
    ...(process.env.PLP_SMOKE_SCREENSHOT_DIR
      ? { PLP_SMOKE_SCREENSHOT_DIR: process.env.PLP_SMOKE_SCREENSHOT_DIR }
      : {}),
  };
  await runSandboxed(
    [
      "-p",
      buildSeatbeltProfile(previewPort, debugPort, userDataDirectory),
      process.execPath,
      "scripts/check-route-smoke.mjs",
    ],
    routeEnv,
    "exact-port browser route smoke",
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  rmSync(userDataDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  rmSync(buildRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
