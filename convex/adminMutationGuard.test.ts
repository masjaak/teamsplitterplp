import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// ---------------------------------------------------------------------------
// Regression guard: every mutation in convex/*.ts must EITHER call
// requireAdmin(...) inside its handler OR be in the explicit
// PUBLIC_BY_DESIGN allowlist. Catches:
//   1. New admin mutations added without gating (security regression)
//   2. Accidentally gating a public-form mutation (would break /room
//      registration flow for anonymous users)
//
// To add a new public-callable mutation, append it here with a comment
// explaining why it must stay open.
// ---------------------------------------------------------------------------

const HERE = dirname(fileURLToPath(import.meta.url));

const PUBLIC_BY_DESIGN: Record<string, string> = {
  // Auth flow itself — pre-auth or self-revoke, not gated by token.
  "auth.ts:_insertAdminSession": "Internal-only, called by verifyAdminPin action.",
  "auth.ts:_logPinAttempt": "Internal-only, called by verifyAdminPin to record rate-limit attempts.",
  "auth.ts:_insertAdmin": "Internal-only, called by registerAdmin action.",
  "auth.ts:_touchAdminLogin": "Internal-only, called by loginAdminWithPassword action to stamp lastLoginAt.",
  "auth.ts:revokeAdminSession": "Logout — caller already proves possession of token.",

  // Public registration forms — anonymous players self-register from the
  // /room page. Server-side validates length, dedupes nicknames, enforces
  // quota (TEAM_REGISTRATION_MAX). DO NOT gate without redesigning the
  // public registration flow.
  "players.ts:submitPlayer": "Legacy public solo registration form.",
  "players.ts:submitPlayerToRoom": "Public solo registration to a specific room.",
  "players.ts:submitTeamToRoom": "Public team registration to a specific room.",

  // Idempotent bootstrap — runs on FIRST app load when no settings row
  // exists. Once the row exists this mutation is a no-op (returns the
  // existing id). Safe to leave open; gating would block new deploys
  // from initializing.
  "settings.ts:ensureDefaultSettings": "Idempotent first-boot bootstrap.",
};

function isConvexModule(src: string): boolean {
  return /\b(mutation|query|action|httpAction)\s*\(\s*\{/.test(src);
}

type MutationDecl = {
  file: string;
  name: string;
  startLine: number;
  body: string;
};

function extractMutations(file: string, src: string): MutationDecl[] {
  const lines = src.split("\n");
  const out: MutationDecl[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^export\s+const\s+(\w+)\s*=\s*mutation\s*\(/);
    if (!m) continue;
    const name = m[1];
    // Walk forward until matching `});` at column 0 — Convex code style
    // closes mutation declarations at the file's left margin.
    let depth = 0;
    const bodyLines: string[] = [];
    let endIdx = i;
    for (let j = i; j < lines.length; j++) {
      const line = lines[j];
      bodyLines.push(line);
      for (const ch of line) {
        if (ch === "{") depth++;
        else if (ch === "}") depth--;
      }
      if (depth === 0 && j > i && /^}\s*\)\s*;?\s*$/.test(line)) {
        endIdx = j;
        break;
      }
    }
    out.push({
      file,
      name,
      startLine: i + 1,
      body: bodyLines.join("\n"),
    });
    i = endIdx;
  }
  return out;
}

describe("convex/ admin mutations require requireAdmin gating", () => {
  it("every non-public mutation calls requireAdmin in its handler", () => {
    const files = readdirSync(HERE).filter(
      (f) =>
        f.endsWith(".ts") &&
        !f.endsWith(".test.ts") &&
        f !== "_generated" &&
        f !== "admin_auth.ts", // admin_auth defines requireAdmin itself
    );

    const offenders: Array<{ file: string; name: string; line: number }> = [];
    const seen = new Set<string>();

    for (const file of files) {
      const path = resolve(HERE, file);
      const src = readFileSync(path, "utf-8");
      if (!isConvexModule(src)) continue;
      const decls = extractMutations(file, src);
      for (const d of decls) {
        const key = `${d.file}:${d.name}`;
        seen.add(key);
        if (PUBLIC_BY_DESIGN[key] !== undefined) continue;
        if (!/\brequireAdmin\s*\(/.test(d.body)) {
          offenders.push({ file: d.file, name: d.name, line: d.startLine });
        }
      }
    }

    // Detect stale entries in the allowlist — keeps the allowlist honest
    // when a mutation gets renamed or removed.
    const stale = Object.keys(PUBLIC_BY_DESIGN).filter((k) => !seen.has(k));

    if (offenders.length > 0 || stale.length > 0) {
      const offenderSummary = offenders
        .map((o) => `  ${o.file}:${o.line}  ${o.name}`)
        .join("\n");
      const staleSummary = stale.map((k) => `  ${k}`).join("\n");
      const lines = [];
      if (offenders.length > 0) {
        lines.push(
          `Found ${offenders.length} ungated admin mutation(s).`,
          `Add \`await requireAdmin(ctx, args.adminToken);\` to handler, or`,
          `if it must stay public, add to PUBLIC_BY_DESIGN with a reason.\n`,
          offenderSummary,
        );
      }
      if (stale.length > 0) {
        lines.push(
          `\nFound ${stale.length} stale entry/entries in PUBLIC_BY_DESIGN`,
          `(mutation no longer exists — remove from allowlist):\n`,
          staleSummary,
        );
      }
      throw new Error(lines.join("\n"));
    }

    expect(offenders).toEqual([]);
    expect(stale).toEqual([]);
  });
});
