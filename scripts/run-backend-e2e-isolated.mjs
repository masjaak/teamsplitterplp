#!/usr/bin/env node
import { randomBytes } from "node:crypto";
import { loadEnv } from "vite";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { dirname, relative, resolve, sep, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildRouteSmokeBuildProfile,
  isPlaywrightManagedBrowserPath,
} from "./route-smoke-isolation.mjs";
import {
  buildBackendE2ESeatbeltProfile,
  getBackendE2EConfig,
  getMissingBackendE2EFixtureVariables,
  startBackendE2EConnectProxy,
} from "./backend-e2e-isolation.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SANDBOX_EXEC = "/usr/bin/sandbox-exec";
const DEFAULT_SPEC = "scripts/e2e/tournament-v2.dev.spec.ts";
const CONFIG_KEYS = [
  "CONVEX_DEPLOYMENT",
  "VITE_CONVEX_URL",
  "VITE_CONVEX_SITE_URL",
  "VITE_CLERK_PUBLISHABLE_KEY",
  "CLERK_JWT_ISSUER_DOMAIN",
  "CLERK_SECRET_KEY",
  "CONVEX_DEPLOY_KEY",
];

function assertIgnoredSecretFile(fileName, { required = false } = {}) {
  const path = resolve(root, fileName);
  if (!existsSync(path)) {
    if (required) throw new Error(`BLOCKED: missing ignored development file ${fileName}`);
    return;
  }
  const ignored = spawnSync("git", ["check-ignore", "--quiet", "--", fileName], {
    cwd: root,
    encoding: "utf8",
  });
  if (ignored.status !== 0) throw new Error(`BLOCKED: ${fileName} is not Git-ignored`);
  if ((statSync(path).mode & 0o077) !== 0) {
    throw new Error(`BLOCKED: ${fileName} must have mode 0600`);
  }
}

function readDevelopmentEnvironment(tempRoot) {
  assertIgnoredSecretFile(".env.local", { required: true });
  assertIgnoredSecretFile(".env.e2e.local");
  const envDirectory = join(tempRoot, "environment");
  mkdirSync(envDirectory, { mode: 0o700 });
  for (const name of [".env.local", ".env.e2e.local"]) {
    const source = resolve(root, name);
    if (existsSync(source)) {
      symlinkSync(source, join(envDirectory, name));
    }
  }

  const saved = new Map();
  const keys = [
    ...CONFIG_KEYS,
    "CLERK_TESTING_TOKEN",
    "CLERK_PUBLISHABLE_KEY",
    "CLERK_FAPI",
    "PLP_E2E_SPEC",
    ...Object.keys(process.env).filter((key) => key.startsWith("PLP_E2E_")),
  ];
  for (const key of new Set(keys)) {
    saved.set(key, process.env[key]);
    delete process.env[key];
  }
  try {
    const fileEnvironment = loadEnv("e2e", envDirectory, "");
    if (saved.get("CONVEX_DEPLOY_KEY")) {
      throw new Error("BLOCKED: CONVEX_DEPLOY_KEY must not be active in the parent environment");
    }
    for (const [key, value] of saved) {
      if (value && value.trim() !== fileEnvironment[key]) {
        throw new Error(
          `BLOCKED: shell override for ${key}; use the ignored dev environment files`,
        );
      }
    }
    return fileEnvironment;
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function requestedSpec(args, env) {
  const index = args.indexOf("--spec");
  const request = (index >= 0 ? args[index + 1] : env.PLP_E2E_SPEC) || DEFAULT_SPEC;
  if (index >= 0 && !args[index + 1]) throw new Error("--spec requires a test file path");
  const path = resolve(root, request);
  const e2eRoot = resolve(root, "scripts/e2e") + sep;
  if (!path.startsWith(e2eRoot) || !path.endsWith(".dev.spec.ts")) {
    throw new Error("BLOCKED: E2E spec must be a .dev.spec.ts file under scripts/e2e");
  }
  return existsSync(path) ? path : null;
}

function reserveLoopbackPort() {
  return new Promise((resolvePort, reject) => {
    const listener = createServer();
    listener.once("error", reject);
    listener.listen(0, "127.0.0.1", () => {
      const address = listener.address();
      const port = typeof address === "object" && address ? address.port : 0;
      listener.close((error) => (error ? reject(error) : resolvePort(port)));
    });
  });
}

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
  return candidates.find(
    (candidate) => existsSync(candidate) && isPlaywrightManagedBrowserPath(candidate, cacheRoot),
  );
}

function runProcess(command, args, env, label) {
  return new Promise((resolveExit, reject) => {
    const child = spawn(command, args, { cwd: root, env, stdio: "inherit" });
    child.once("error", (error) =>
      reject(new Error(`BLOCKED: could not start ${label}: ${error.message}`)),
    );
    child.once("exit", (code, signal) => {
      if (signal) reject(new Error(`${label} exited on ${signal}`));
      else if (code !== 0) reject(new Error(`${label} exited with code ${code}`));
      else resolveExit();
    });
  });
}

function assertSafeBuild(buildDirectory) {
  const clientDirectory = resolve(buildDirectory, "client");
  if (!existsSync(clientDirectory)) throw new Error("backend E2E build has no client output");
  const blockedHosts = [
    "mellow-ermine-742.convex.cloud",
    "mellow-ermine-742.convex.site",
    "clerk.pakloginpak.web.id",
    "teamsplitterplp.vercel.app",
  ];
  const visit = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = resolve(directory, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile() && /\.(?:m?js)$/i.test(entry.name)) {
        const source = readFileSync(path, "utf8").toLowerCase();
        const blocked = blockedHosts.find((host) => source.includes(host));
        if (blocked)
          throw new Error(`backend E2E build contains a production endpoint: ${blocked}`);
        if (/\bsk_(?:test|live)_[a-z0-9_-]{20,}\b/i.test(source)) {
          throw new Error("backend E2E build contains Clerk Secret Key material");
        }
      }
    }
  };
  visit(buildDirectory);
}

async function runBackendE2E(args) {
  if (process.platform !== "darwin" || !existsSync(SANDBOX_EXEC)) {
    throw new Error("BLOCKED: backend E2E requires macOS Seatbelt; no unisolated fallback exists");
  }

  const tempRoot = mkdtempSync(join(tmpdir(), "plp-backend-e2e-"));
  let proxy;
  try {
    // The SSR bundle externalizes packages and resolves them from the temp build root.
    symlinkSync(join(root, "node_modules"), join(tempRoot, "node_modules"), "dir");
    const env = readDevelopmentEnvironment(tempRoot);
    const config = getBackendE2EConfig(env);
    const missing = getMissingBackendE2EFixtureVariables(env);
    const preflight = args.includes("--preflight");
    const specPath = requestedSpec(args, env);
    if (preflight) {
      if (missing.length > 0) {
        throw new Error(
          `BLOCKED: missing ignored development E2E variables: ${missing.join(", ")}`,
        );
      }
      if (!specPath)
        throw new Error(`BLOCKED: backend browser E2E spec is missing: ${DEFAULT_SPEC}`);
      console.log(
        `BACKEND_E2E_PREFLIGHT PASS; exact development hosts: ${config.allowedHosts.join(", ")}`,
      );
      return;
    }
    if (missing.length > 0) {
      throw new Error(`BLOCKED: missing ignored development E2E variables: ${missing.join(", ")}`);
    }
    if (!specPath) throw new Error(`BLOCKED: backend browser E2E spec is missing: ${DEFAULT_SPEC}`);

    const chromiumPath = findPlaywrightBrowser();
    if (!chromiumPath) {
      throw new Error("BLOCKED: Playwright Chromium is not installed in the local browser cache");
    }

    const proxyToken = randomBytes(32).toString("hex");
    proxy = await startBackendE2EConnectProxy({
      allowedHosts: new Set(config.allowedHosts),
      proxyToken,
    });
    const previewPort = await reserveLoopbackPort();
    let debugPort = await reserveLoopbackPort();
    while (debugPort === previewPort || debugPort === proxy.port)
      debugPort = await reserveLoopbackPort();
    const buildDirectory = join(tempRoot, "dist");
    const browserTemporaryDirectory = mkdtempSync(join(tempRoot, "browser-tmp-"));
    const fixtureLedgerPath = join(
      tmpdir(),
      `plp-backend-e2e-fixtures-${process.pid}-${Date.now()}.json`,
    );
    const userDataDirectory = join(browserTemporaryDirectory, "plp-e2e-profile");
    const browserProfile = buildBackendE2ESeatbeltProfile({
      previewPort,
      debugPort,
      proxyPort: proxy.port,
      userDataDirectory,
      temporaryDirectory: browserTemporaryDirectory,
    });
    const browserProfilePath = join(tempRoot, "backend-e2e.sb");
    writeFileSync(browserProfilePath, browserProfile, { mode: 0o600 });
    const buildEnv = {
      PATH: process.env.PATH ?? "/usr/bin:/bin",
      HOME: process.env.HOME ?? homedir(),
      TMPDIR: tmpdir(),
      ...(process.env.LANG ? { LANG: process.env.LANG } : {}),
      PLP_ROUTE_SMOKE_MODE: "backend-e2e",
      CONVEX_DEPLOYMENT: env.CONVEX_DEPLOYMENT,
      VITE_CONVEX_URL: env.VITE_CONVEX_URL,
      VITE_CONVEX_SITE_URL: env.VITE_CONVEX_SITE_URL,
      VITE_CLERK_PUBLISHABLE_KEY: env.VITE_CLERK_PUBLISHABLE_KEY,
      CLERK_JWT_ISSUER_DOMAIN: env.CLERK_JWT_ISSUER_DOMAIN,
    };
    const viteCli = resolve(root, "node_modules/vite/bin/vite.js");
    await runProcess(
      SANDBOX_EXEC,
      [
        "-p",
        buildRouteSmokeBuildProfile(),
        process.execPath,
        viteCli,
        "build",
        "--outDir",
        buildDirectory,
        "--emptyOutDir",
      ],
      buildEnv,
      "loopback-only backend E2E build",
    );
    assertSafeBuild(buildDirectory);

    const childEnv = {
      ...buildEnv,
      TMPDIR: browserTemporaryDirectory,
      ...Object.fromEntries(
        ["CLERK_TESTING_TOKEN", ...Object.keys(env).filter((key) => key.startsWith("PLP_E2E_"))]
          .filter((key) => env[key])
          .map((key) => [key, env[key]]),
      ),
      CLERK_PUBLISHABLE_KEY: env.VITE_CLERK_PUBLISHABLE_KEY,
      CLERK_FAPI: new URL(config.clerkOrigin).hostname,
      PLP_E2E_PREVIEW_PORT: String(previewPort),
      PLP_E2E_FIXTURE_LEDGER: fixtureLedgerPath,
      PLP_E2E_DEBUG_PORT: String(debugPort),
      PLP_E2E_PROXY_URL: `http://127.0.0.1:${proxy.port}`,
      PLP_E2E_PROXY_TOKEN: proxyToken,
      PLP_E2E_BUILD_DIR: buildDirectory,
      PLP_E2E_SPEC_PATH: specPath,
      PLP_E2E_CHROMIUM_PATH: chromiumPath,
    };
    let browserRunError;
    try {
      await runProcess(
        SANDBOX_EXEC,
        [
          "-f",
          browserProfilePath,
          process.execPath,
          resolve(root, "scripts/run-backend-e2e-client.mjs"),
        ],
        childEnv,
        "loopback-only backend browser E2E",
      );
    } catch (error) {
      browserRunError = error instanceof Error ? error : new Error("Backend browser E2E failed.");
    }
    const blocked = proxy.blockedDestinations
      .map((destination) => `${destination.host} (${destination.reason})`)
      .join(", ");
    if (browserRunError) {
      if (blocked) {
        browserRunError.message = `${browserRunError.message}\nUnexpected proxy destinations were denied: ${blocked}`;
      }
      throw browserRunError;
    }
    if (blocked) throw new Error(`Unexpected proxy destinations were denied: ${blocked}`);
    console.log(
      `BACKEND_E2E_ISOLATED PASS; development hosts only: ${config.allowedHosts.join(", ")}`,
    );
  } finally {
    if (proxy) await proxy.close();
    rmSync(tempRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

runBackendE2E(process.argv.slice(2)).catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
