// Env-safety guard. Fails if any real env file is tracked by git, and
// (with --require-staging) fails if the active CONVEX_DEPLOYMENT is prod.
// Never prints secret values — only file paths and a dev/prod label.
//
// Rules mirror src/lib/env-safety.ts (unit-tested).
//
//   node scripts/check-env-safety.mjs                 # tracked-env check
//   node scripts/check-env-safety.mjs --require-staging # also block prod deploy

import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

function findTrackedEnvOffenders(trackedFiles) {
  return trackedFiles.filter((file) => {
    const base = file.split("/").pop() ?? file;
    if (base === ".env.example") return false;
    return /^\.env($|\.)/.test(base);
  });
}

function classifyConvexDeployment(envFileText) {
  for (const rawLine of envFileText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const match = line.match(/^CONVEX_DEPLOYMENT\s*=\s*(\S+)/);
    if (!match) continue;
    if (match[1].startsWith("prod:")) return "prod";
    if (match[1].startsWith("dev:")) return "dev";
    return "none";
  }
  return "none";
}

const requireStaging = process.argv.includes("--require-staging");
let failed = false;

// 1) No real env file may be tracked.
const tracked = execSync("git ls-files", { encoding: "utf-8" }).split("\n").filter(Boolean);
const offenders = findTrackedEnvOffenders(tracked);
if (offenders.length > 0) {
  failed = true;
  console.error("FAIL: env file(s) tracked by git — remove before continuing:");
  for (const f of offenders) console.error(`  - ${f}`);
} else {
  console.log("Pass: no env files are tracked.");
}

// 2) Optional: active Convex deployment must be staging/dev for deploys.
if (existsSync(".env.local")) {
  const deployment = classifyConvexDeployment(readFileSync(".env.local", "utf-8"));
  if (deployment === "prod") {
    console.error("WARN: active CONVEX_DEPLOYMENT is PRODUCTION.");
    if (requireStaging) {
      failed = true;
      console.error("FAIL: refusing staging deploy while target is production.");
    }
  } else {
    console.log(`Pass: active CONVEX_DEPLOYMENT is ${deployment}.`);
  }
}

process.exit(failed ? 1 : 0);
