import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";

const [baselineFile, baselineRoot, currentFile, outputFile] = process.argv.slice(2);
if (!baselineFile || !baselineRoot || !currentFile || !outputFile) {
  throw new Error(
    "Usage: node compare-lint.mjs <baseline-json> <baseline-root> <current-json> <output-json>",
  );
}

const cwd = process.cwd();
const baselineRootPath = resolve(baselineRoot);
const diagnostics = (path) => JSON.parse(readFileSync(path, "utf8"));
const baselineRows = diagnostics(baselineFile);
const currentRows = diagnostics(currentFile);
const statusEntries = execFileSync(
  "git",
  ["status", "--porcelain=v1", "-z", "--untracked-files=all"],
  { cwd, encoding: "utf8" },
)
  .split("\0")
  .filter(Boolean)
  .map((entry) => ({ status: entry.slice(0, 2), path: entry.slice(3) }))
  .filter(({ path }) => /\.(?:[cm]?js|jsx|ts|tsx)$/.test(path));
const changedPaths = statusEntries.map(({ path }) => path);
const untrackedPaths = statusEntries
  .filter(({ status }) => status === "??")
  .map(({ path }) => path);
const diff = execFileSync("git", ["diff", "--no-ext-diff", "--unified=0", "--no-color"], {
  cwd,
  encoding: "utf8",
});
const addedRanges = new Map();
let diffPath;
for (const line of diff.split("\n")) {
  if (line.startsWith("+++ b/")) {
    diffPath = line.slice("+++ b/".length);
    continue;
  }
  const hunk = line.match(/^@@ .* \+(\d+)(?:,(\d+))? @@/);
  if (!hunk || !diffPath) continue;
  const start = Number(hunk[1]);
  const count = hunk[2] === undefined ? 1 : Number(hunk[2]);
  if (count === 0) continue;
  const ranges = addedRanges.get(diffPath) ?? [];
  ranges.push([start, start + count - 1]);
  addedRanges.set(diffPath, ranges);
}

function normalizeRows(rows, root) {
  const result = new Map();
  for (const row of rows) {
    const filePath = relative(root, row.filePath).replaceAll("\\", "/");
    result.set(
      filePath,
      row.messages.map((message) => ({ ...message, filePath })),
    );
  }
  return result;
}

const baselineByPath = normalizeRows(baselineRows, baselineRootPath);
const currentByPath = normalizeRows(currentRows, cwd);

function fingerprint(message, position = true) {
  return JSON.stringify({
    filePath: message.filePath,
    ruleId: message.ruleId,
    severity: message.severity,
    message: message.message,
    ...(position
      ? {
          line: message.line ?? null,
          column: message.column ?? null,
          endLine: message.endLine ?? null,
          endColumn: message.endColumn ?? null,
        }
      : {}),
  });
}

function countFingerprints(messages, position) {
  const counts = new Map();
  for (const message of messages) {
    const key = fingerprint(message, position);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

function difference(before, after) {
  const keys = new Set([...before.keys(), ...after.keys()]);
  const result = [];
  for (const key of keys) {
    const delta = (after.get(key) ?? 0) - (before.get(key) ?? 0);
    for (let i = 0; i < delta; i += 1) result.push(JSON.parse(key));
  }
  return result;
}

function counts(rows) {
  return rows.reduce(
    (total, row) => {
      total.errors += row.errorCount;
      total.warnings += row.warningCount;
      return total;
    },
    { errors: 0, warnings: 0 },
  );
}

const baselineTotal = counts(baselineRows);
const currentTotal = counts(currentRows);
const changedDiagnostics = changedPaths.flatMap((filePath) => [
  ...(baselineByPath.get(filePath) ?? []),
  ...(currentByPath.get(filePath) ?? []),
]);
const exactBefore = countFingerprints(
  changedPaths.flatMap((filePath) => baselineByPath.get(filePath) ?? []),
  true,
);
const exactAfter = countFingerprints(
  changedPaths.flatMap((filePath) => currentByPath.get(filePath) ?? []),
  true,
);
const normalizedBefore = countFingerprints(
  changedPaths.flatMap((filePath) => baselineByPath.get(filePath) ?? []),
  false,
);
const normalizedAfter = countFingerprints(
  changedPaths.flatMap((filePath) => currentByPath.get(filePath) ?? []),
  false,
);
const exactAdded = difference(exactBefore, exactAfter);
const exactRemoved = difference(exactAfter, exactBefore);
const normalizedAdded = difference(normalizedBefore, normalizedAfter);
const baselineChangedDiagnostics = changedPaths.flatMap(
  (filePath) => baselineByPath.get(filePath) ?? [],
);
const v2ChangedDiagnostics = changedPaths.flatMap((filePath) => currentByPath.get(filePath) ?? []);
const untrackedDiagnostics = untrackedPaths.flatMap(
  (filePath) => currentByPath.get(filePath) ?? [],
);
const diagnosticsOnAddedLines = v2ChangedDiagnostics.filter((message) => {
  if (untrackedPaths.includes(message.filePath)) return true;
  return (addedRanges.get(message.filePath) ?? []).some(
    ([start, end]) => (message.line ?? 0) <= end && (message.endLine ?? message.line ?? 0) >= start,
  );
});

function perFileCounts(paths, byPath) {
  return paths.map((filePath) => {
    const messages = byPath.get(filePath) ?? [];
    return {
      filePath,
      errors: messages.filter((message) => message.severity === 2).length,
      warnings: messages.filter((message) => message.severity === 1).length,
    };
  });
}

const output = {
  generatedAt: new Date().toISOString(),
  fingerprintDefinition:
    "Exact: relative file path, rule, severity, message, and source range. Normalized: same fields excluding source range to detect line-shift-only changes.",
  baseline: { root: baselineRootPath, totals: baselineTotal },
  v2: { root: cwd, totals: currentTotal },
  changedSourceFiles: changedPaths.length,
  changedFileDiagnostics: {
    baselineErrors: baselineChangedDiagnostics.filter((message) => message.severity === 2).length,
    v2Errors: v2ChangedDiagnostics.filter((message) => message.severity === 2).length,
    baselineWarnings: baselineChangedDiagnostics.filter((message) => message.severity === 1).length,
    v2Warnings: v2ChangedDiagnostics.filter((message) => message.severity === 1).length,
    untrackedFileErrors: untrackedDiagnostics.filter((message) => message.severity === 2).length,
    untrackedFileWarnings: untrackedDiagnostics.filter((message) => message.severity === 1).length,
    addedLineErrors: diagnosticsOnAddedLines.filter((message) => message.severity === 2).length,
    addedLineWarnings: diagnosticsOnAddedLines.filter((message) => message.severity === 1).length,
    addedLineDiagnostics: diagnosticsOnAddedLines,
    perFileV2: perFileCounts(changedPaths, currentByPath).filter(
      (row) => row.errors > 0 || row.warnings > 0,
    ),
    untrackedDiagnostics,
    baselineDiagnostics: baselineChangedDiagnostics,
    v2Diagnostics: v2ChangedDiagnostics,
    exactAdded,
    exactRemoved,
    normalizedAdded,
    diagnostics: [...new Set(changedDiagnostics.map((message) => fingerprint(message, true)))].map(
      (key) => JSON.parse(key),
    ),
  },
};

writeFileSync(resolve(outputFile), `${JSON.stringify(output, null, 2)}\n`);
process.stdout.write(
  `${JSON.stringify({
    baseline: baselineTotal,
    v2: currentTotal,
    changedSourceFiles: changedPaths.length,
    exactAdded: exactAdded.length,
    normalizedAdded: normalizedAdded.length,
    output: relative(cwd, resolve(outputFile)),
  })}\n`,
);
