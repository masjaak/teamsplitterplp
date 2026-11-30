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
  // Auth flow — self-revoke logout (caller proves token possession).
  // The _insert*/_log*/_touch* helpers are now internalMutation /
  // internalQuery (NOT client-callable), so they no longer belong here.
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

  // Phase 2 — Player Profile mutations (staging branch). Identity is
  // the Clerk userId passed by the frontend. Server validates input
  // shape + nickname dedupe; auth happens at the client (Clerk) and
  // is verified server-side later when we wire the official Convex+
  // Clerk JWT integration.
  "profiles.ts:createProfile": "Phase 2 — user creates own profile post Clerk signup.",
  "profiles.ts:submitOnboarding":
    "Member onboarding upsert; Convex derives the current Clerk user and writes only that user's profile.",
  "profiles.ts:updateProfile": "Phase 2 — user edits own profile (clerkUserId enforced).",
  "tournamentResponses.ts:setMyResponse":
    "Phase 3 — member RSVPs own availability (clerkUserId enforced).",
  "tournamentResponses.ts:clearMyResponse":
    "Phase 3 — member clears own RSVP (clerkUserId enforced).",
  "tournamentParticipation.ts:joinTournamentSolo":
    "Logged-in member joins current room using own profile (clerkUserId enforced).",
  "tournamentParticipation.ts:joinTournamentWithParty":
    "Logged-in member stores own party preference only (clerkUserId enforced).",
  "tournamentSquads.ts:generateLogoUploadUrl":
    "Member squad logo upload; requireRoomEligibleMemberProfile binds the Clerk identity.",
  "tournamentSquads.ts:submit":
    "Captain squad submission; identity from requireRoomEligibleMemberProfile, server-validated roster.",
  "tournamentSquads.ts:respondInvitation":
    "Invited member only; the invitation is matched to the caller's verified profile.",
  "tournamentSquads.ts:resendInvitation": "PIC-only, rate limited; ownership checked against the token identity.",
  "tournamentSquads.ts:finalize": "PIC-only; requires every roster invitation accepted.",
  "tournamentSquads.ts:withdraw": "Captain-only withdraw; ownership checked against the token identity.",
  "tournamentSquads.ts:disputeRoster":
    "Listed player reports wrong roster inclusion; membership checked against the token identity.",
  "tournamentParticipation.ts:leaveTournament":
    "Logged-in member cancels own room participation before assignment (clerkUserId enforced).",
  "push.ts:subscribePush": "Phase 5 — member opts in to push notifications (clerkUserId enforced).",
  "push.ts:unsubscribePush":
    "Phase 5 — member opts out of push notifications (clerkUserId enforced).",
  "push.ts:deactivatePushSubscriptionByEndpoint":
    "Phase 5 — member resets own browser push subscription (clerkUserId enforced).",
  "attendance.ts:selfCheckIn": "Phase 8 — member self-check-in (clerkUserId enforced).",
  "playerHistory.ts:logCalendarEngagement":
    "Phase 10 — member logs own calendar engagement (clerkUserId enforced, lightweight tracking).",
  "publicReviews.ts:submit":
    "Public review submission from member profile; stores only consented public-safe fields pending admin approval.",
  "analytics.ts:recordEvent":
    "Lightweight page/app open counters; stores event type, path, timestamp, anonymous session or Clerk user id only.",
  "signedUsers.ts:upsertCurrentUserSeen":
    "Logged-in user updates own signed-user presence snapshot (clerkUserId enforced).",
  "notifications.ts:markRead":
    "Eligible member marks only an Inbox notification owned by their server-derived Clerk identity.",
  "communityInviteCampaigns.ts:recordInviteOpened":
    "Inbox owner records only the first open of their server-derived community invite.",
  "communityInviteCampaigns.ts:resolveInvite":
    "Inbox owner resolves only their active community invite through server-derived Clerk identity.",
  "communityInviteJoinClaims.ts:submitMyJoinClaim":
    "Inbox owner submits only for their clicked invite through server-derived Clerk identity.",
  "merchOrders.ts:submitOrderRequest":
    "Logged-in verified member submits only their own order through server-derived Clerk identity.",

  // Phase 2 (member↔database linking) — member-facing. clerkUserId is
  // client-supplied (same staging trust model as profiles). Server
  // re-verifies a STRONG exact match before auto-link and refuses rows
  // owned by another user; ambiguous matches only create a pending
  // claim that an admin must approve (reviewMemberClaim IS gated).
  "memberLink.ts:linkMyMemberRow":
    "Phase 2 — member auto-links own strong match (server re-verifies; row ownership enforced).",
  "memberLink.ts:requestMemberClaim":
    "Phase 2 — member requests claim for review (no link until admin approves).",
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

function resolveHandlerBody(file: string, moduleSource: string, declaration: MutationDecl): string {
  const handlerName = declaration.body.match(/\bhandler\s*:\s*(\w+)/)?.[1];
  if (!handlerName) return declaration.body;

  for (const match of moduleSource.matchAll(
    /import\s*\{([\s\S]*?)\}\s*from\s*["'](\.[^"']+)["']/g,
  )) {
    const imported = match[1]
      .split(",")
      .map((entry) => entry.trim().split(/\s+as\s+/))
      .find(([original, local]) => (local ?? original) === handlerName)?.[0];
    if (!imported) continue;

    const relativePath = match[2];
    const handlerPath = resolve(HERE, `${relativePath}.ts`);
    let handlerSource: string;
    try {
      handlerSource = readFileSync(handlerPath, "utf8");
    } catch {
      continue;
    }

    const exportedHandler = new RegExp(
      `export\\s+(?:async\\s+)?function\\s+${imported}\\b|export\\s+const\\s+${imported}\\s*=`,
    );
    const start = handlerSource.search(exportedHandler);
    if (start < 0) continue;
    const nextExport = handlerSource.slice(start + 1).search(/\nexport\s/);
    return handlerSource.slice(start, nextExport < 0 ? undefined : start + 1 + nextExport);
  }

  return declaration.body;
}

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
        f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== "_generated" && f !== "admin_auth.ts", // admin_auth defines requireAdmin itself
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
        const handlerBody = resolveHandlerBody(file, src, d);
        if (!/\brequireAdmin(?:Capability|AnyCapability)?\s*\(/.test(handlerBody)) {
          offenders.push({ file: d.file, name: d.name, line: d.startLine });
        }
      }
    }

    // Detect stale entries in the allowlist — keeps the allowlist honest
    // when a mutation gets renamed or removed.
    const stale = Object.keys(PUBLIC_BY_DESIGN).filter((k) => !seen.has(k));

    if (offenders.length > 0 || stale.length > 0) {
      const offenderSummary = offenders.map((o) => `  ${o.file}:${o.line}  ${o.name}`).join("\n");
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
