#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { RELEASE_STEPS, runReleaseSteps, releaseStepEnvironment } from "./release-check-lib.mjs";

try {
  runReleaseSteps(RELEASE_STEPS, (step) =>
    spawnSync(step.command, step.args, {
      cwd: process.cwd(),
      stdio: "inherit",
      env: releaseStepEnvironment(step, process.env),
    }),
  );
  console.log("\n✅ release:check passed. This commit is ready for deployment review.");
} catch (error) {
  console.error(
    `\n❌ release:check stopped: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
}
