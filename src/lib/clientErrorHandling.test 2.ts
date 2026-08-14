import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// ---------------------------------------------------------------------------
// Convex's ConvexError carries its message on `error.data`, not
// `error.message`. Reading `error.message` directly leaks the wire wrapper
// "[CONVEX M(...)] Server Error Called by client" into the toast and tells
// users nothing useful.
//
// This regression test scans the whole client tree (src/) for the
// "e instanceof Error ? e.message" pattern. Use extractErrorMessage from
// @/lib/errors instead — it falls back to e.data first, then strips the
// Convex wrapper, then uses a caller-provided Indonesian default.
//
// Scope: src/ only. test files / errors.ts itself / errors.test.ts are
// allowed to mention the pattern (they document or test it).
// ---------------------------------------------------------------------------

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = resolve(HERE, "..");

function listFilesRecursive(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = resolve(dir, name);
    const s = statSync(path);
    if (s.isDirectory()) {
      out.push(...listFilesRecursive(path));
      continue;
    }
    if (!path.endsWith(".ts") && !path.endsWith(".tsx")) continue;
    out.push(path);
  }
  return out;
}

const ALLOWED_FILES = new Set([
  resolve(SRC_ROOT, "lib/errors.ts"),
  resolve(SRC_ROOT, "lib/errors.test.ts"),
  resolve(SRC_ROOT, "lib/clientErrorHandling.test.ts"),
]);

const PATTERN = /e\s+instanceof\s+Error\s*\?\s*e\.message/;

describe("frontend catch handlers use extractErrorMessage", () => {
  it("no `e instanceof Error ? e.message` slips into src/ — use extractErrorMessage instead", () => {
    const files = listFilesRecursive(SRC_ROOT).filter(
      (f) => !ALLOWED_FILES.has(f),
    );
    const offenders: Array<{ file: string; line: number; text: string }> = [];

    for (const file of files) {
      const src = readFileSync(file, "utf-8");
      if (!PATTERN.test(src)) continue;
      const lines = src.split("\n");
      lines.forEach((line, i) => {
        if (PATTERN.test(line)) {
          offenders.push({
            file: file.replace(`${SRC_ROOT}/`, "src/"),
            line: i + 1,
            text: line.trim(),
          });
        }
      });
    }

    if (offenders.length > 0) {
      const summary = offenders
        .map((o) => `  ${o.file}:${o.line}  ${o.text}`)
        .join("\n");
      throw new Error(
        `Found ${offenders.length} \`e instanceof Error ? e.message\` in src/.\n` +
          `Use extractErrorMessage(e, "fallback") from @/lib/errors instead — Convex\n` +
          `errors carry their user-facing text on \`error.data\`, not \`error.message\`.\n\n` +
          summary,
      );
    }
    expect(offenders).toEqual([]);
  });
});
