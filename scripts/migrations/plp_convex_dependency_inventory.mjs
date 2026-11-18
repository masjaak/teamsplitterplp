#!/usr/bin/env node
/**
 * Conservative PLP Convex contract inventory for a full Supabase cutover.
 * Uses only source files and reports module counts/explicit API references.
 * This is NOT proof of endpoint parity. A cutover gate must still be approved.
 */
import { readdir, readFile } from "node:fs/promises";
import { resolve, relative, join, extname } from "node:path";
import { pathToFileURL } from "node:url";

const CODE_EXTENSIONS = new Set([".js", ".jsx", ".ts", ".tsx", ".mjs"]);
const IGNORE_DIRS = new Set(["node_modules", "dist", "build", "_generated", ".git"]);
const SOURCE_PATTERNS = {
  convexImport: /from\s*["']convex(?:\/[^"']*)?["']/g,
  reactiveQuery: /\buseQuery\s*\(/g,
  reactiveMutation: /\buseMutation\s*\(/g,
  reactiveAction: /\buseAction\s*\(/g,
  convexClient: /\b(?:getConvexClient|getConvexHttpClient|ConvexReactClient|ConvexHttpClient)\b/g,
  convexProvider: /\bConvexProvider(?:WithClerk)?\b/g,
  convexApiRef: /\b(?:api|internal)\.[A-Za-z_$][\w$]*\.[A-Za-z_$][\w$]*/g,
};
const BACKEND_PATTERNS = {
  convexBackendModule: /from\s*["'](?:\.\/_generated\/server|convex\/[^"']+)["']/g,
  convexDatabase: /\bctx\.db\./g,
  convexScheduler: /\bctx\.scheduler\./g,
  convexStorage: /\bctx\.storage\./g,
  convexRunInternal: /\bctx\.run(?:Query|Mutation|Action)\s*\(/g,
};

export function shouldIgnoreFile(name) {
  if (name.endsWith(".d.ts") || name.endsWith(".test.ts")
      || name.endsWith(".test.tsx") || name.endsWith(".spec.ts")
      || name.endsWith(".spec.tsx") || name === "routeTree.gen.ts") return true;
  return !CODE_EXTENSIONS.has(extname(name));
}

export function summarizeText(text, patterns) {
  const counts = {};
  for (const [key, pattern] of Object.entries(patterns)) {
    counts[key] = [...text.matchAll(pattern)].length;
  }
  return counts;
}

async function* walk(dir) {
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); }
  catch (error) { if (error.code === "ENOENT") return; throw error; }
  for (const entry of entries) {
    if (entry.isDirectory() && !IGNORE_DIRS.has(entry.name)) {
      yield* walk(join(dir, entry.name));
    } else if (entry.isFile() && !shouldIgnoreFile(entry.name)) {
      yield join(dir, entry.name);
    }
  }
}

export async function inventory(root) {
  const byGroup = { frontend: [], backend: [] };
  for (const [group, dirname, patterns] of [
    ["frontend", "src", SOURCE_PATTERNS],
    ["backend", "convex", BACKEND_PATTERNS],
  ]) {
    for await (const file of walk(join(root, dirname))) {
      const body = await readFile(file, "utf8");
      const counts = summarizeText(body, patterns);
      if (Object.values(counts).some(Boolean)) {
        byGroup[group].push({ file: relative(root, file), matches: counts });
      }
    }
  }
  const totals = {};
  for (const [group, entries] of Object.entries(byGroup)) {
    const patterns = group === "frontend" ? SOURCE_PATTERNS : BACKEND_PATTERNS;
    const counts = Object.fromEntries(Object.keys(patterns).map(k => [k, 0]));
    for (const entry of entries) {
      for (const [key, n] of Object.entries(entry.matches)) counts[key] += n;
    }
    totals[group] = { affectedFiles: entries.length, matches: counts };
  }
  return {
    scope: "production/plp-canonical source baseline plus migration branch changes",
    method: "static literal source matches; excludes tests and generated files; does not infer dynamic API calls",
    totals,
    productionSupabaseCutoverReadyByDependencyCheck:
      totals.frontend.affectedFiles === 0 && totals.backend.affectedFiles === 0,
    samples: {
      frontend: byGroup.frontend.slice(0, 30).map(x=>x.file),
      backend: byGroup.backend.slice(0, 30).map(x=>x.file),
    },
  };
}

export async function main(argv = process.argv.slice(2)) {
  const root = resolve(process.cwd());
  const report = await inventory(root);
  console.log(JSON.stringify(report, null, 2));
  if (argv.includes("--enforce-zero-convex")
      && !report.productionSupabaseCutoverReadyByDependencyCheck) {
    console.error("PLP PROD SUPABASE CUTOVER BLOCKED: remaining Convex runtime dependencies.");
    process.exitCode = 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
