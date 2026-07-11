#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { RELEASE_STEPS, runReleaseSteps } from "./release-check-lib.mjs";

try {
  runReleaseSteps(RELEASE_STEPS, ({ command, args }) =>
    spawnSync(command, args, { cwd: process.cwd(), stdio: "inherit" }),
  );
  console.log("\n✅ release:check passed. This commit is ready for deployment review.");
} catch (error) {
  console.error(
    `\n❌ release:check stopped: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
}
