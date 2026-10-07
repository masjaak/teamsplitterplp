import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const sourceExtensions = [".ts", ".tsx", ".d.ts", ".js", ".jsx", ".mts", ".cts", ".mjs", ".cjs"];
const assetPattern = /\.(?:css|svg|png|jpe?g|webp|gif|avif|woff2?|ttf|otf)(?:\?.*)?$/i;
const compilerOptionsByRoot = new Map();

function normalized(filePath) {
  return filePath.split(path.sep).join("/");
}

function sourceKind(fileName) {
  if (fileName.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (/\.(?:jsx|mjs|cjs)$/.test(fileName)) return ts.ScriptKind.JSX;
  return ts.ScriptKind.TS;
}

export function collectImportEdges(source, from) {
  const file = ts.createSourceFile(from, source, ts.ScriptTarget.Latest, true, sourceKind(from));
  const edges = [];
  const add = (specifier, kind, typeOnly) => edges.push({ from, specifier, kind, typeOnly });

  const visit = (node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      const named = clause?.namedBindings;
      const typeOnly = Boolean(
        clause?.isTypeOnly ||
          (named && ts.isNamedImports(named) && named.elements.length > 0 && named.elements.every((item) => item.isTypeOnly)),
      );
      add(node.moduleSpecifier.text, "import", typeOnly);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const named = node.exportClause;
      const typeOnly = Boolean(
        node.isTypeOnly ||
          (named && ts.isNamedExports(named) && named.elements.length > 0 && named.elements.every((item) => item.isTypeOnly)),
      );
      add(node.moduleSpecifier.text, "reexport", typeOnly);
    } else if (ts.isCallExpression(node) && node.arguments.length > 0 && ts.isStringLiteral(node.arguments[0])) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        add(node.arguments[0].text, "dynamic", false);
      } else if (ts.isIdentifier(node.expression) && node.expression.text === "require") {
        add(node.arguments[0].text, "require", false);
      }
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference) &&
      node.moduleReference.expression &&
      ts.isStringLiteral(node.moduleReference.expression)
    ) {
      add(node.moduleReference.expression.text, "import-equals", false);
    }
    ts.forEachChild(node, visit);
  };

  visit(file);
  return edges;
}

function getCompilerOptions(root) {
  const absoluteRoot = path.resolve(root);
  if (compilerOptionsByRoot.has(absoluteRoot)) return compilerOptionsByRoot.get(absoluteRoot);
  const configPath = ts.findConfigFile(absoluteRoot, ts.sys.fileExists, "tsconfig.json");
  if (!configPath) throw new Error(`Could not find tsconfig.json under ${absoluteRoot}`);
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, "\n"));
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, path.dirname(configPath));
  compilerOptionsByRoot.set(absoluteRoot, parsed.options);
  return parsed.options;
}

export function resolveLocalImportTarget(root, from, specifier, suppliedOptions) {
  if (!specifier.startsWith(".") && !specifier.startsWith("@/")) return null;
  const absoluteRoot = path.resolve(root);
  const cleanSpecifier = specifier.split("?", 1)[0];
  const options = suppliedOptions ?? getCompilerOptions(absoluteRoot);
  const aliases = options.paths ?? {};
  let basePaths = [];
  if (cleanSpecifier.startsWith("@/")) {
    for (const [pattern, substitutions] of Object.entries(aliases)) {
      const star = pattern.indexOf("*");
      const prefix = star < 0 ? pattern : pattern.slice(0, star);
      const suffix = star < 0 ? "" : pattern.slice(star + 1);
      if (!cleanSpecifier.startsWith(prefix) || !cleanSpecifier.endsWith(suffix)) continue;
      const middle = cleanSpecifier.slice(prefix.length, cleanSpecifier.length - suffix.length || undefined);
      for (const substitution of substitutions) {
        const target = star < 0 ? substitution : substitution.replace("*", middle);
        basePaths.push(path.resolve(options.pathsBasePath ?? options.baseUrl ?? absoluteRoot, target));
      }
    }
  } else {
    basePaths.push(path.resolve(absoluteRoot, path.dirname(from), cleanSpecifier));
  }

  const candidates = [];
  for (const basePath of basePaths) {
    const extension = path.extname(basePath);
    if (sourceExtensions.includes(extension)) {
      candidates.push(basePath);
      if ([".js", ".jsx", ".mjs", ".cjs"].includes(extension)) {
        for (const sourceExtension of [".ts", ".tsx", ".d.ts", ".mts", ".cts"]) {
          candidates.push(basePath.slice(0, -extension.length) + sourceExtension);
        }
      }
    } else {
      if (extension) candidates.push(basePath);
      for (const sourceExtension of sourceExtensions) candidates.push(basePath + sourceExtension);
      for (const sourceExtension of sourceExtensions) candidates.push(path.join(basePath, `index${sourceExtension}`));
    }
  }
  if (assetPattern.test(specifier)) {
    const existing = candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
    return {
      path: normalized(path.relative(absoluteRoot, existing ?? basePaths[0] ?? "")),
      kind: "asset",
    };
  }
  const resolved = candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
  if (!resolved) return { path: null, kind: "unresolved" };
  const resolvedPath = normalized(path.relative(absoluteRoot, resolved));
  return { path: resolvedPath, kind: getSizeAuditExclusion(resolvedPath) === "generated" ? "generated" : "source" };
}

function adminDomain(filePath) {
  const prefix = "src/features/admin/";
  if (!filePath.startsWith(prefix)) return null;
  return filePath.slice(prefix.length).split("/")[0];
}

function edgeKey(edge) {
  return JSON.stringify([edge.from, edge.to, edge.kind, edge.typeOnly]);
}

export function findUnexpectedAdminImports(edges, allowed) {
  const allowanceKeys = new Set(allowed.map(edgeKey));
  const seenAllowances = new Set();
  const unexpected = [];
  for (const edge of edges) {
    const sourceDomain = adminDomain(edge.from);
    const targetDomain = adminDomain(edge.to);
    const sourceIsFeature = sourceDomain !== null;
    const targetIsFeature = targetDomain !== null;
    const sourceIsShared = sourceDomain === "shared";
    const targetIsShared = targetDomain === "shared";
    const sourceIsRoute = edge.from.startsWith("src/routes/");
    const targetIsRoute = edge.to.startsWith("src/routes/");

    if (
      (sourceIsFeature && targetIsRoute) ||
      (sourceIsRoute && targetIsRoute) ||
      (sourceIsShared && targetIsFeature && !targetIsShared)
    ) {
      unexpected.push(edge);
      continue;
    }
    if (sourceIsFeature && targetIsFeature && !sourceIsShared && !targetIsShared && sourceDomain !== targetDomain) {
      const key = edgeKey(edge);
      if (allowanceKeys.has(key)) seenAllowances.add(key);
      else unexpected.push(edge);
    }
  }
  return {
    unexpected,
    stale: allowed.filter((edge) => !seenAllowances.has(edgeKey(edge))),
  };
}

export function findRuntimeCycles(edges) {
  const graph = new Map();
  for (const edge of edges) {
    if (edge.typeOnly || !edge.to) continue;
    if (!graph.has(edge.from)) graph.set(edge.from, new Set());
    graph.get(edge.from).add(edge.to);
  }
  const visited = new Set();
  const active = new Set();
  const stack = [];
  const cycles = new Map();

  const visit = (node) => {
    if (active.has(node)) {
      const start = stack.indexOf(node);
      const cycle = [...stack.slice(start), node];
      const ring = cycle.slice(0, -1);
      const rotations = ring.map((_, index) => [...ring.slice(index), ...ring.slice(0, index)]);
      const key = rotations.map((items) => items.join("\0")).sort()[0];
      cycles.set(key, [...key.split("\0"), key.split("\0")[0]]);
      return;
    }
    if (visited.has(node)) return;
    visited.add(node);
    active.add(node);
    stack.push(node);
    for (const target of [...(graph.get(node) ?? [])].sort()) visit(target);
    stack.pop();
    active.delete(node);
  };

  for (const node of [...graph.keys()].sort()) visit(node);
  return [...cycles.values()].sort((a, b) => a.join("\0").localeCompare(b.join("\0")));
}

export function getSizeAuditExclusion(filePath) {
  const normalizedPath = normalized(filePath);
  const baseName = path.posix.basename(normalizedPath);
  if (normalizedPath.includes("/node_modules/") || normalizedPath.startsWith("node_modules/")) return "vendor";
  if (normalizedPath === "src/routeTree.gen.ts" || normalizedPath.startsWith("convex/_generated/")) return "generated";
  if (normalizedPath === "convex/seedData.ts" || normalizedPath === "src/services/indonesia-regencies.ts") return "generated-dataset";
  if (normalizedPath === "convex/schema.ts") return "schema";
  if (normalizedPath === "src/lib/admin-database-member.test-support.ts") return "test-support";
  if (
    /(?:^|\/)(?:__tests__|tests|fixtures)(?:\/|$)/.test(normalizedPath) ||
    /\.(?:test|spec)\.[^.]+$/.test(baseName) ||
    baseName.endsWith(".d.ts")
  ) return baseName.endsWith(".d.ts") ? "generated" : "test";
  if (normalizedPath.startsWith("dist/") || normalizedPath.startsWith("build/")) return "generated";
  return null;
}

function targetLines(filePath, baselineRecord) {
  if (baselineRecord?.targetLines) return baselineRecord.targetLines;
  if (filePath.startsWith("src/routes/")) return 250;
  if (filePath.startsWith("src/features/") || filePath.startsWith("src/components/")) return 500;
  return 700;
}

export function inspectFileSizes(files, baseline) {
  const records = new Map(baseline.files.map((record) => [record.path, record]));
  const current = new Map();
  const failures = [];
  const warnings = [];
  const debt = [];
  let schema = null;

  for (const file of files) {
    const exclusion = getSizeAuditExclusion(file.path);
    if (exclusion === "schema") {
      schema = { path: file.path, lines: file.source.split("\n").length };
      continue;
    }
    if (exclusion) continue;
    const lines = file.source.split("\n").length;
    current.set(file.path, lines);
    const record = records.get(file.path);
    if (record) {
      if (lines > record.maxLines) failures.push({ kind: "growth", path: file.path, lines, maxLines: record.maxLines });
      if (lines < 800) failures.push({ kind: "stale-record", path: file.path });
      debt.push({ path: file.path, lines, targetLines: targetLines(file.path, record), status: record.status });
    } else {
      const target = targetLines(file.path);
      if (lines > target) warnings.push({ kind: "target-overrun", path: file.path, lines, targetLines: target });
      if (lines >= 800) warnings.push({ kind: "hard-warning", path: file.path, lines });
      if (lines >= 1000) failures.push({ kind: "unrecorded-oversized", path: file.path, lines });
    }
  }

  for (const record of baseline.files) {
    if (!current.has(record.path)) failures.push({ kind: "stale-record", path: record.path });
  }
  if (!baseline.schema || !schema) {
    failures.push({ kind: "missing-schema-baseline", path: baseline.schema?.path ?? "convex/schema.ts" });
  } else if (schema.lines > baseline.schema.maxLines) {
    failures.push({ kind: "schema-growth", path: schema.path, lines: schema.lines, maxLines: baseline.schema.maxLines });
  }

  return { failures, warnings, debt, schema: baseline.schema ? { ...baseline.schema, lines: schema?.lines } : null };
}
