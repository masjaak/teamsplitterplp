#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, resolve } from "node:path";
import {
  assertNoProductionEndpointsInBuild,
  createOfflineRouteSmokeViteConfig,
} from "./route-smoke-build-lib.mjs";
import { verifyRouteSmokeBuildIsolation } from "./route-smoke-isolation.mjs";

const BUILD_ISOLATION_MARKER = "macos-seatbelt-loopback-build-v1";
const outputDirectory = resolve(process.argv[2] ?? "");
const outputRoot = dirname(outputDirectory);
const safeOutputDirectory =
  basename(outputDirectory) === "dist" &&
  dirname(outputRoot) === resolve(tmpdir()) &&
  /^plp-route-smoke-build-[A-Za-z0-9_-]+$/.test(basename(outputRoot));

if (
  process.platform !== "darwin" ||
  process.env.PLP_ROUTE_SMOKE_BUILD_ISOLATION !== BUILD_ISOLATION_MARKER ||
  !safeOutputDirectory ||
  !createOfflineRouteSmokeViteConfig(process.env, process.cwd())
) {
  console.error(
    "BLOCKED: route-smoke build requires its loopback-only Seatbelt profile and temporary output directory.",
  );
  process.exit(1);
}

try {
  await verifyRouteSmokeBuildIsolation();
  console.log(
    "🔒 route-smoke build isolation PASS: TCP loopback works; external TCP/UDP and local UDP are denied; preview bind is fixed to 127.0.0.1.",
  );
} catch (error) {
  console.error(
    `BLOCKED: route-smoke build isolation could not be proven: ${error instanceof Error ? error.message : error}`,
  );
  process.exit(1);
}

const viteEntry = resolve(process.cwd(), "node_modules/vite/bin/vite.js");
if (!existsSync(viteEntry)) {
  console.error("BLOCKED: offline route-smoke build requires installed Vite.");
  process.exit(1);
}

const env = {
  PATH: process.env.PATH ?? "/usr/bin:/bin",
  HOME: process.env.HOME ?? homedir(),
  TMPDIR: tmpdir(),
  NODE_ENV: "production",
  PLP_ROUTE_SMOKE_MODE: "offline-fixture",
};
if (process.env.LANG) env.LANG = process.env.LANG;

const child = spawn(
  process.execPath,
  [viteEntry, "build", "--mode", "route-smoke", "--outDir", outputDirectory, "--emptyOutDir"],
  { cwd: process.cwd(), env, stdio: "inherit" },
);
const buildResult = await new Promise((resolve, reject) => {
  child.once("error", reject);
  child.once("exit", (code, signal) => {
    if (signal) reject(new Error(`offline route-smoke build exited on ${signal}`));
    else if (code !== 0) reject(new Error(`offline route-smoke build exited with code ${code}`));
    else resolve();
  });
});
void buildResult;

try {
  assertNoProductionEndpointsInBuild(outputDirectory);
  console.log(
    "🧪 route-smoke build PASS: actual app with local fixture providers; Vite env files disabled; production endpoint scan clean.",
  );
} catch (error) {
  console.error(`BLOCKED: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
