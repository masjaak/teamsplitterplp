import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// ---------------------------------------------------------------------------
// Regression: Convex sanitizes `throw new Error(...)` messages in production
// — the client receives "Server Error" instead of the original message. To
// keep user-facing errors readable on Vercel (which talks to the prod
// Convex deployment), every mutation/query in convex/ must throw
// ConvexError, not Error.
//
// This test scans every Convex MODULE file (one that actually defines
// `mutation(`, `query(`, or `action(`) for `throw new Error(`. Pure helpers
// (bracketPairing.ts, roomTime.ts, roomSlug.ts) are skipped — they run on
// the client too and Error there isn't sanitized.
// ---------------------------------------------------------------------------

const HERE = dirname(fileURLToPath(import.meta.url));

function isConvexModule(src: string): boolean {
  return /\b(mutation|query|action|httpAction)\s*\(\s*\{/.test(src);
}

describe("convex/ mutations and queries use ConvexError for user-facing errors", () => {
  it("no `throw new Error(` slips into a Convex module", () => {
    const files = readdirSync(HERE).filter(
      (f) =>
        f.endsWith(".ts") &&
        !f.endsWith(".test.ts") &&
        f !== "_generated", // _generated is a directory anyway
    );

    const offenders: Array<{ file: string; line: number; text: string }> = [];

    for (const file of files) {
      const path = resolve(HERE, file);
      const src = readFileSync(path, "utf-8");
      if (!isConvexModule(src)) continue;
      const lines = src.split("\n");
      lines.forEach((line, i) => {
        if (/throw\s+new\s+Error\s*\(/.test(line)) {
          offenders.push({ file, line: i + 1, text: line.trim() });
        }
      });
    }

    if (offenders.length > 0) {
      // Render a friendly diagnostic so a future regression points at
      // exactly which file/line to fix.
      const summary = offenders
        .map((o) => `  ${o.file}:${o.line}  ${o.text}`)
        .join("\n");
      throw new Error(
        `Found ${offenders.length} \`throw new Error(...)\` inside Convex modules.\n` +
          `Production Convex sanitizes these to "Server Error". Use ConvexError instead.\n\n` +
          summary,
      );
    }

    expect(offenders).toEqual([]);
  });
});
