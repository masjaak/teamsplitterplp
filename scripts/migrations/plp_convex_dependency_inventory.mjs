#!/usr/bin/env node
/**
 * Conservative PLP Convex contract inventory for a full Supabase cutover.
 * Uses only source files and reports module counts/explicit API references.
 * This is NOT proof of endpoint parity. A cutover gate must still be approved.
 */
import { readdir, readFile } from "node:fs/promises";
import { resolve, relative, join, extname } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const CODE_EXTENSIONS = new Set([".js", ".jsx", ".ts", ".tsx", ".mjs"]);
const IGNORE_DIRS = new Set([
  "node_modules",
  "dist",
  "build",
  "_generated",
  ".git",
  "fixtures",
  "__tests__",
]);
const SOURCE_PATTERNS = {
  convexImport: /from\s*["']convex(?:\/[^"']*)?["']/g,
  reactiveQuery: /\buseQuery\s*\(/g,
  reactiveMutation: /\buseMutation\s*\(/g,
  reactiveAction: /\buseAction\s*\(/g,
  convexClient: /\b(?:getConvexClient|getConvexHttpClient|ConvexReactClient|ConvexHttpClient)\b/g,
  convexProvider: /\bConvexProvider(?:WithClerk)?\b/g,
  convexApiRef: /\b(?:api|anyApi|internal)\.[A-Za-z_$][\w$]*\.[A-Za-z_$][\w$]*/g,
};
const BACKEND_PATTERNS = {
  convexBackendModule: /from\s*["'](?:\.\/_generated\/server|convex\/[^"']+)["']/g,
  convexDatabase: /\bctx\.db\./g,
  convexScheduler: /\bctx\.scheduler\./g,
  convexStorage: /\bctx\.storage\./g,
  convexRunInternal: /\bctx\.run(?:Query|Mutation|Action)\s*\(/g,
};
const COLLECTION_ACCESS = /\bctx\.db\.(query|insert|replace)\s*\(\s*["']([A-Za-z0-9_]+)["']/g;

export function shouldIgnoreFile(name) {
  if (
    name.startsWith("test_") ||
    name.endsWith(".d.ts") ||
    /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(name) ||
    name === "routeTree.gen.ts"
  )
    return true;
  return !CODE_EXTENSIONS.has(extname(name));
}

export function collectApiReferences(body, filename) {
  const source = ts.createSourceFile(
    filename,
    body,
    ts.ScriptTarget.Latest,
    true,
    /\.[jt]sx$/.test(filename) ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const aliases = new Map(["api", "anyApi", "internal"].map((name) => [name, [name]]));
  const declarations = [];
  const nodes = [];
  const registrations = [];
  const environment = [];
  const builders = new Map(
    [
      "query",
      "mutation",
      "action",
      "internalQuery",
      "internalMutation",
      "internalAction",
      "httpAction",
    ].map((name) => [name, name]),
  );
  function path(node) {
    if (ts.isIdentifier(node)) return aliases.get(node.text);
    if (
      ts.isAsExpression(node) ||
      ts.isTypeAssertionExpression(node) ||
      ts.isParenthesizedExpression(node)
    )
      return path(node.expression);
    if (ts.isPropertyAccessExpression(node)) {
      const parent = path(node.expression);
      return parent ? [...parent, node.name.text] : null;
    }
    if (ts.isElementAccessExpression(node)) {
      const parent = path(node.expression);
      return parent
        ? [
            ...parent,
            node.argumentExpression && ts.isStringLiteralLike(node.argumentExpression)
              ? node.argumentExpression.text
              : null,
          ]
        : null;
    }
    return null;
  }
  function visit(node) {
    nodes.push(node);
    if (
      ts.isImportSpecifier(node) &&
      ["anyApi", "api", "internal"].includes(node.propertyName?.text ?? node.name.text)
    ) {
      aliases.set(node.name.text, [node.propertyName?.text ?? node.name.text]);
    }
    if (ts.isImportSpecifier(node) && builders.has(node.propertyName?.text ?? node.name.text)) {
      builders.set(node.name.text, builders.get(node.propertyName?.text ?? node.name.text));
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer)
      declarations.push(node);
    ts.forEachChild(node, visit);
  }
  visit(source);
  for (let pass = 0; pass <= declarations.length; pass++) {
    let changed = false;
    for (const node of declarations) {
      const value = path(node.initializer);
      if (value && JSON.stringify(value) !== JSON.stringify(aliases.get(node.name.text))) {
        aliases.set(node.name.text, value);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const result = {
    static: [],
    dynamic: [],
    registrations,
    environment,
    parseErrors: source.parseDiagnostics.length,
  };
  for (const node of nodes) {
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
    if (
      ts.isVariableStatement(node) &&
      node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    ) {
      for (const declaration of node.declarationList.declarations) {
        const init = declaration.initializer;
        if (
          ts.isIdentifier(declaration.name) &&
          init &&
          ts.isCallExpression(init) &&
          ts.isIdentifier(init.expression) &&
          builders.has(init.expression.text)
        ) {
          registrations.push({
            operation: declaration.name.text,
            kind: builders.get(init.expression.text),
            line,
          });
        }
      }
    }
    if (!ts.isPropertyAccessExpression(node) && !ts.isElementAccessExpression(node)) continue;
    const parent = node.parent;
    if (
      (ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)) &&
      parent.expression === node
    )
      continue;
    const access = path(node);
    if (access?.includes(null)) result.dynamic.push({ namespace: access[0], line });
    else if (access?.length >= 3)
      result.static.push({ module: access.slice(1, -1).join("/"), operation: access.at(-1), line });
    const envObject = node.expression;
    const key = ts.isPropertyAccessExpression(node)
      ? node.name.text
      : node.argumentExpression && ts.isStringLiteralLike(node.argumentExpression)
        ? node.argumentExpression.text
        : null;
    if (
      key?.includes("CONVEX") &&
      ((ts.isPropertyAccessExpression(envObject) && envObject.name.text === "env") ||
        (ts.isIdentifier(envObject) && ["env", "environment"].includes(envObject.text)))
    )
      environment.push({ name: key, line });
  }
  return result;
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
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  for (const entry of entries) {
    if (entry.isDirectory() && !IGNORE_DIRS.has(entry.name)) {
      yield* walk(join(dir, entry.name));
    } else if (entry.isFile() && !shouldIgnoreFile(entry.name)) {
      yield join(dir, entry.name);
    }
  }
}

export async function inventory(root) {
  const byGroup = { frontend: [], backend: [], operations: [] };
  const clientApiContracts = new Map();
  const operationalApiContracts = new Map();
  const dynamicReferences = [];
  const registeredBackendOperations = [];
  const environmentBindings = [];
  const parseFailures = [];
  const collectionUses = new Map();
  for (const [group, dirname, patterns] of [
    ["frontend", "src", SOURCE_PATTERNS],
    ["backend", "convex", BACKEND_PATTERNS],
    ["operations", "scripts", SOURCE_PATTERNS],
    ["operations", "api", SOURCE_PATTERNS],
  ]) {
    for await (const file of walk(join(root, dirname))) {
      const body = await readFile(file, "utf8");
      const counts = summarizeText(body, patterns);
      const references = collectApiReferences(body, file);
      if (references.parseErrors)
        parseFailures.push({ file: relative(root, file), errors: references.parseErrors });
      dynamicReferences.push(
        ...references.dynamic.map((r) => ({ ...r, file: relative(root, file), group })),
      );
      environmentBindings.push(
        ...references.environment.map((r) => ({ ...r, file: relative(root, file), group })),
      );
      if (group === "backend")
        registeredBackendOperations.push(
          ...references.registrations.map((r) => ({
            ...r,
            module: relative(join(root, "convex"), file).replace(/\.[^.]+$/, ""),
            file: relative(root, file),
          })),
        );
      if (group === "backend") {
        for (const match of body.matchAll(COLLECTION_ACCESS)) {
          const [, operation, collection] = match;
          const entry = collectionUses.get(collection) ?? {
            collection,
            references: 0,
            files: new Set(),
            operations: new Set(),
          };
          entry.references += 1;
          entry.files.add(relative(root, file));
          entry.operations.add(operation);
          collectionUses.set(collection, entry);
        }
      }
      if (group !== "backend") {
        const contractMap = group === "frontend" ? clientApiContracts : operationalApiContracts;
        for (const ref of references.static) {
          const key = ref.module + "." + ref.operation;
          const entry = contractMap.get(key) ?? {
            module: ref.module,
            operation: ref.operation,
            references: 0,
            files: new Set(),
          };
          entry.references++;
          entry.files.add(relative(root, file));
          contractMap.set(key, entry);
        }
      }
      if (
        Object.values(counts).some(Boolean) ||
        references.static.length ||
        references.dynamic.length ||
        references.environment.length
      ) {
        byGroup[group].push({ file: relative(root, file), matches: counts });
      }
    }
  }
  const totals = {};
  for (const [group, entries] of Object.entries(byGroup)) {
    const patterns = group === "backend" ? BACKEND_PATTERNS : SOURCE_PATTERNS;
    const counts = Object.fromEntries(Object.keys(patterns).map((k) => [k, 0]));
    for (const entry of entries) {
      for (const [key, n] of Object.entries(entry.matches)) counts[key] += n;
    }
    totals[group] = { affectedFiles: entries.length, matches: counts };
  }
  function contractRows(map) {
    return [...map.values()]
      .map((entry) => ({
        module: entry.module,
        operation: entry.operation,
        references: entry.references,
        impactedFiles: entry.files.size,
      }))
      .sort(
        (a, b) =>
          b.references - a.references ||
          a.module.localeCompare(b.module) ||
          a.operation.localeCompare(b.operation),
      );
  }
  const contracts = contractRows(clientApiContracts);
  const operationalContracts = contractRows(operationalApiContracts);
  const modules = [...new Set(contracts.map((x) => x.module))].sort();
  return {
    scope: "current production/plp-canonical source worktree; static scan only",
    method:
      "TypeScript syntax for API references/aliases/indexed calls and registrations; conservative text counts for runtime primitives; excludes test/fixture/generated sources",
    totals,
    clientApiContractInventory: {
      distinctModules: modules.length,
      distinctStaticOperations: contracts.length,
      referenceOccurrences: contracts.reduce((sum, x) => sum + x.references, 0),
      byModule: modules.map((module) => ({
        module,
        distinctOperations: contracts.filter((x) => x.module === module).length,
        references: contracts
          .filter((x) => x.module === module)
          .reduce((sum, x) => sum + x.references, 0),
      })),
      mostReferencedOperations: contracts.slice(0, 30),
      operations: contracts,
      note: "Computed nonliteral references are reported separately and still require manual tracing. No dataflow through function parameters or cross-file aliases is inferred.",
    },
    operationalApiContractInventory: {
      distinctStaticOperations: operationalContracts.length,
      operations: operationalContracts,
    },
    dynamicReferences,
    environmentBindings,
    registeredBackendOperations,
    collectionUsageInventory: [...collectionUses.values()]
      .map((entry) => ({
        collection: entry.collection,
        references: entry.references,
        files: [...entry.files].sort(),
        operations: [...entry.operations].sort(),
      }))
      .sort((a, b) => a.collection.localeCompare(b.collection)),
    parseFailures,
    productionSupabaseCutoverReadyByDependencyCheck:
      parseFailures.length === 0 &&
      Object.values(totals).every((group) => group.affectedFiles === 0),
    samples: {
      frontend: byGroup.frontend.slice(0, 30).map((x) => x.file),
      backend: byGroup.backend.slice(0, 30).map((x) => x.file),
      operations: byGroup.operations.map((x) => x.file),
    },
  };
}

export async function main(argv = process.argv.slice(2)) {
  const root = resolve(process.cwd());
  const report = await inventory(root);
  console.log(JSON.stringify(report, null, 2));
  if (
    argv.includes("--enforce-zero-convex") &&
    !report.productionSupabaseCutoverReadyByDependencyCheck
  ) {
    console.error("PLP PROD SUPABASE CUTOVER BLOCKED: remaining Convex runtime dependencies.");
    process.exitCode = 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
