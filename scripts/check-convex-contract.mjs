#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import {
  CRITICAL_CONVEX_MODULES,
  collectCriticalAnyApiReferences,
  collectGeneratedApiReferences,
  collectMemberVerificationContractViolations,
  collectExportedFunctions,
  findMissingReferences,
} from "./convex-contract-lib.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const sourceFiles = [];

function walk(directory) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path);
    else if ([".ts", ".tsx"].includes(extname(path)) && !path.includes(".test."))
      sourceFiles.push(path);
  }
}

walk(join(ROOT, "src"));
const legacyReferences = sourceFiles.flatMap((file) =>
  collectCriticalAnyApiReferences(readFileSync(file, "utf8")).map((reference) => ({
    reference,
    file: relative(ROOT, file),
  })),
);
const references = sourceFiles.flatMap((file) => {
  const source = readFileSync(file, "utf8");
  return [...collectCriticalAnyApiReferences(source), ...collectGeneratedApiReferences(source)].map(
    (reference) => ({ reference, file: relative(ROOT, file) }),
  );
});
const memberVerificationFiles = [
  "src/features/admin/member-verification/MemberVerificationAdminSection.tsx",
  "src/routes/profile.tsx",
];
const memberVerificationViolations = memberVerificationFiles.flatMap((file) => {
  const source = readFileSync(join(ROOT, file), "utf8");
  return collectMemberVerificationContractViolations(source).map(
    (violation) => `${file} ${violation}`,
  );
});
const exportsByModule = new Map();
for (const moduleName of CRITICAL_CONVEX_MODULES) {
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
const missingGeneratedModules = [...CRITICAL_CONVEX_MODULES].filter(
  (moduleName) =>
    !generatedApi.includes(`import type * as ${moduleName} from "../${moduleName}.js"`),
);

if (missing.length || missingGeneratedModules.length || memberVerificationViolations.length) {
  console.error("❌ Convex contract check failed.");
  for (const reference of missing) {
    const files = references
      .filter((item) => item.reference === reference)
      .map((item) => item.file);
    console.error(`   - ${reference} is referenced by ${files.join(", ")} but is not exported`);
  }
  for (const moduleName of missingGeneratedModules) {
    console.error(`   - convex/_generated/api.d.ts does not include module ${moduleName}`);
  }
  for (const violation of memberVerificationViolations) console.error(`   - ${violation}`);
  process.exit(1);
}

console.log(
  `✅ Convex contract check: ${new Set(references.map(({ reference }) => reference)).size} critical generated/legacy references resolve to source exports.`,
);
console.log(
  `⚠️  Unrelated critical anyApi inventory: ${legacyReferences.length} usages remain outside the migrated Member Verification scope.`,
);
