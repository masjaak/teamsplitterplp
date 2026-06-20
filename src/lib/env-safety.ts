// Pure env-safety rules shared by the guard script
// (scripts/check-env-safety.mjs). No I/O, no secret values — just the
// classification logic, unit-tested in env-safety.test.ts.

/**
 * Given the list of git-tracked file paths, return the ones that are
 * real environment files (and therefore must NOT be committed).
 * `.env.example` is always allowed (placeholders only).
 */
export function findTrackedEnvOffenders(trackedFiles: string[]): string[] {
  return trackedFiles.filter((file) => {
    const base = file.split("/").pop() ?? file;
    if (base === ".env.example") return false;
    // ".env", ".env.local", ".env.production", ".env.local.before-*", etc.
    return /^\.env($|\.)/.test(base);
  });
}

/**
 * Classify the ACTIVE (first uncommented) CONVEX_DEPLOYMENT line as
 * "prod", "dev", or "none". Commented lines are ignored. Used to block
 * deploys that would target production.
 */
export function classifyConvexDeployment(envFileText: string): "prod" | "dev" | "none" {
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
