#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import {
  CRITICAL_CONVEX_MODULES,
  LANDING_ASSET_MIGRATED_FILES,
  collectAnyApiReferences,
  collectExportedFunctions,
  collectLandingAssetAnyApiReferences,
  collectLandingAssetGeneratedApiReferences,
  collectLandingAssetUnsafeCasts,
  findMissingLandingAssetGeneratedReferences,
  findMissingReferences,
} from "./convex-contract-lib.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const sourceFiles = [];

function walk(directory) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path);
    else if ([".ts", ".tsx"].includes(extname(path)) && !path.includes(".test.")) sourceFiles.push(path);
  }
}

walk(join(ROOT, "src"));
const references = sourceFiles.flatMap((file) =>
  collectAnyApiReferences(readFileSync(file, "utf8")).map((reference) => ({
    reference,
    file: relative(ROOT, file),
  })),
);
const frontendModules = new Set(references.map(({ reference }) => reference.split(".")[0]));
const exportsByModule = new Map();
for (const moduleName of new Set([...CRITICAL_CONVEX_MODULES, ...frontendModules])) {
  const file = join(ROOT, "convex", `${moduleName}.ts`);
  exportsByModule.set(
    moduleName,
    existsSync(file) ? collectExportedFunctions(readFileSync(file, "utf8")) : new Set(),
  );
}
const missing = findMissingReferences(
  references.map(({ reference }) => reference),
  exportsByModule,
);
const generatedApi = readFileSync(join(ROOT, "convex/_generated/api.d.ts"), "utf8");
const missingGeneratedModules = [...new Set([...CRITICAL_CONVEX_MODULES, ...frontendModules])].filter(
  (moduleName) => !generatedApi.includes(`import type * as ${moduleName} from "../${moduleName}.js"`),
);
const landingAssetFiles = LANDING_ASSET_MIGRATED_FILES.map((file) => join(ROOT, file));
const landingAssetAnyApi = landingAssetFiles.flatMap((file) =>
  collectLandingAssetAnyApiReferences(readFileSync(file, "utf8")).map((reference) => ({
    reference,
    file: relative(ROOT, file),
  })),
);
const landingAssetGeneratedApi = landingAssetFiles.flatMap((file) =>
  collectLandingAssetGeneratedApiReferences(readFileSync(file, "utf8")).map((reference) => ({
    reference,
    file: relative(ROOT, file),
  })),
);
const landingAssetUnsafeCasts = landingAssetFiles.flatMap((file) =>
  collectLandingAssetUnsafeCasts(readFileSync(file, "utf8")).map((cast) => ({
    cast,
    file: relative(ROOT, file),
  })),
);
const missingLandingAssetGeneratedReferences = findMissingLandingAssetGeneratedReferences(
  landingAssetGeneratedApi.map(({ reference }) => reference),
  exportsByModule.get("landingAssets"),
);

if (
  missing.length ||
  missingGeneratedModules.length ||
  landingAssetAnyApi.length ||
  landingAssetUnsafeCasts.length ||
  missingLandingAssetGeneratedReferences.length
) {
  console.error("❌ Convex contract check failed.");
  for (const reference of missing) {
    const files = references.filter((item) => item.reference === reference).map((item) => item.file);
    console.error(`   - ${reference} is referenced by ${files.join(", ")} but is not exported`);
  }
  for (const moduleName of missingGeneratedModules) {
    console.error(`   - convex/_generated/api.d.ts does not include module ${moduleName}`);
  }
  for (const { reference, file } of landingAssetAnyApi) {
    console.error(`   - ${file} reintroduced forbidden ${reference} through anyApi`);
  }
  for (const { cast, file } of landingAssetUnsafeCasts) {
    console.error(`   - ${file} reintroduced forbidden Landing Assets cast ${cast}`);
  }
  for (const reference of missingLandingAssetGeneratedReferences) {
    console.error(`   - generated ${reference} is not exported by convex/landingAssets.ts`);
  }
  process.exit(1);
}

console.log(
  `✅ Convex API contract check: ${new Set(references.map(({ reference }) => reference)).size} frontend anyApi references resolve to generated modules and source exports.`,
);
console.log(
  `✅ Landing Assets contract check: ${landingAssetGeneratedApi.length} generated api references; 0 anyApi references in migrated callers.`,
);
