// Phase 2 — link a logged-in Clerk member to an imported
// `memberDatabaseRows` record (+ ambiguous-claim flow + admin review).
//
// SECURITY MODEL (read before changing): this project does NOT verify
// the Clerk JWT server-side — `clerkUserId`/`email` are client-supplied
// (the documented staging pattern; see convex/profiles.ts and
// tournamentResponses.ts). So we are deliberately conservative:
//   - auto-link (linkMyMemberRow) requires a SERVER-RE-VERIFIED strong
//     exact match (email / plpUsername / mlbbId) on an unclaimed row;
//   - everything else becomes a `memberClaims` request that an ADMIN
//     must approve;
//   - a row already owned by another user can never be taken;
//   - private fields (phone, rawRow) are never returned to members —
//     only the admin review query exposes them.
//
// The richer matching/ranking logic lives + is unit-tested in
// src/lib/member-match.ts (frontend). This file re-implements the small
// exact-match + normalization pieces inline so the Convex deploy bundle
// stays self-contained (no imports from the app's src/ tree).

import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireAdmin } from "./admin_auth";
import { logMemberDatabaseAudit } from "./memberDatabaseAdmin";
import { requireCurrentClerkUserId } from "./authz";

// ---------------------------------------------------------------------------
// Inline helpers (kept tiny + dependency-free for the Convex bundle)
// ---------------------------------------------------------------------------

const norm = (s: string | undefined | null): string =>
  (s ?? "").normalize("NFKC").trim().toLowerCase();

// Inline (Convex bundle can't import from src/lib). Mirrors
// src/lib/member-match.ts normalizeMlbbId: primary numeric id + optional
// zone, so "28844695 (1234)" matches "28844695". Empty id when blank.
function normalizeMlbbIdKey(raw: string | undefined | null): string {
  const groups = (raw ?? "").match(/\d+/g) ?? [];
  return groups[0] ?? "";
}

function maskEmail(email: string | undefined | null): string | null {
  const e = (email ?? "").trim();
  if (!e) return null;
  const at = e.indexOf("@");
  if (at <= 0) return e;
  return `${e[0]}***${e.slice(at)}`;
}

function normalizeRole(raw: string | undefined): string | undefined {
  const r = norm(raw).split(/[,/|]/)[0]?.trim() ?? "";
  if (!r) return undefined;
  if (/(^|\b)(exp|explane|explaner|offlane|fighter)/.test(r)) return "EXP";
  if (/(^|\b)(mid|midlane|mage)/.test(r)) return "Mid";
  if (/(^|\b)(jungle|jungler|jgl|hunter)/.test(r)) return "Jungle";
  if (/(^|\b)(gold|goldlane|marksman|mm|adc)/.test(r)) return "Gold";
  if (/(^|\b)(roam|roamer|support|tank|sup)/.test(r)) return "Roam";
  return undefined;
}

function normalizeRank(raw: string | undefined): string | undefined {
  const r = norm(raw);
  if (!r) return undefined;
  if (r.includes("immortal")) return "Mythical Immortal";
  if (r.includes("glory")) return "Mythical Glory";
  if (r.includes("honor") || r.includes("honour")) return "Mythical Honor";
  if (r.includes("mythic")) return "Mythic";
  if (r.includes("grandmaster")) return "Grandmaster";
  if (r.includes("legend")) return "Legend";
  if (r.includes("epic")) return "Epic";
  if (r.includes("master")) return "Master";
  if (r.includes("elite")) return "Elite";
  if (r.includes("warrior")) return "Warrior";
  return undefined;
}

type MemberRowDoc = {
  _id: unknown;
  displayName?: string;
  plpUsername?: string;
  mlbbNickname?: string;
  mlbbId?: string;
  role?: string;
  rank?: string;
  city?: string;
  province?: string;
  email?: string;
  status: string;
  matchedClerkUserId?: string;
  matchedProfileId?: Id<"profiles">;
  updatedAt?: number;
};

// Server-side STRONG exact match re-verification (auto-link gate).
// Priority: MLBB ID (primary key) → email. Username is deliberately
// EXCLUDED: usernames can collide, so a username-only hit must never
// auto-claim — it goes through the admin-reviewed claim flow instead.
function strongMatchReason(
  input: { email?: string; username?: string; profileMlbbId?: string },
  row: MemberRowDoc,
): "email" | "mlbbId" | null {
  const inputId = normalizeMlbbIdKey(input.profileMlbbId);
  if (inputId && normalizeMlbbIdKey(row.mlbbId) === inputId) return "mlbbId";
  if (input.email && norm(row.email) && norm(row.email) === norm(input.email)) return "email";
  return null;
}

// Member-facing SAFE projection — never includes phone or rawRow.
function safeMemberRow(row: MemberRowDoc) {
  return {
    _id: row._id,
    displayName: row.displayName ?? null,
    plpUsername: row.plpUsername ?? null,
    mlbbNickname: row.mlbbNickname ?? null,
    mlbbId: row.mlbbId ?? null,
    role: row.role ?? null,
    rank: row.rank ?? null,
    emailMasked: maskEmail(row.email),
    status: row.status,
  };
}

function safeProfile(profile: ProfileDoc | null) {
  if (!profile) {
    return {
      displayName: "Akun terhubung",
      username: null,
      avatarUrl: null,
    };
  }
  return {
    displayName:
      profile.displayName?.trim() ||
      profile.ingameNicknameDisplay?.trim() ||
      profile.ingameNickname?.trim() ||
      "Akun terhubung",
    username: profile.ingameNicknameDisplay ?? profile.ingameNickname ?? null,
    avatarUrl: profile.avatar ?? null,
  };
}

function safeClaimRow(row: MemberRowDoc | null) {
  if (!row) return null;
  return {
    ...safeMemberRow(row),
    city: row.city ?? null,
    province: row.province ?? null,
    email: row.email ?? null,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function getProfileForClaimedRow(ctx: any, row: MemberRowDoc): Promise<ProfileDoc | null> {
  if (row.matchedProfileId) {
    const profile = (await ctx.db.get(row.matchedProfileId)) as ProfileDoc | null;
    if (profile) return profile;
  }
  if (!row.matchedClerkUserId) return null;
  return (
    (await ctx.db
      .query("profiles")
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .withIndex("by_clerkUserId", (q: any) => q.eq("clerkUserId", row.matchedClerkUserId!))
      .unique()) as ProfileDoc | null
  );
}

// ---------------------------------------------------------------------------
// Profile prefill (only fills EMPTY fields — never overwrites)
// ---------------------------------------------------------------------------

type ProfileDoc = {
  _id: Id<"profiles">;
  clerkUserId: string;
  displayName?: string;
  whatsappName?: string;
  ingameNickname?: string;
  ingameNicknameDisplay?: string;
  mobileLegendId?: string;
  mainRole?: string;
  currentRank?: string;
  avatar?: string;
};

function isEmpty(v: string | undefined): boolean {
  return !v || !v.trim();
}

async function prefillProfileFromRow(
  // Hand-rolled ctx kept narrow for clarity. The patch signature
  // accepts an optional rest arg so this type is structurally
  // compatible with Convex's real MutationCtx['db']['patch'], which
  // is `(id, patch, options?) => Promise`. Without the rest arg, TS
  // refuses the assignment because of arity.
  ctx: {
    db: {
      patch: (
        id: Id<"profiles">,
        patch: Record<string, unknown>,
        ...rest: unknown[]
      ) => Promise<unknown>;
    };
  },
  profile: ProfileDoc,
  row: MemberRowDoc,
): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (isEmpty(profile.whatsappName) && row.displayName?.trim())
    patch.whatsappName = row.displayName.trim();
  const nickname = row.mlbbNickname?.trim() || row.plpUsername?.trim();
  if (isEmpty(profile.ingameNickname) && nickname) patch.ingameNickname = nickname.toLowerCase();
  if (isEmpty(profile.mobileLegendId) && row.mlbbId?.trim())
    patch.mobileLegendId = row.mlbbId.trim();
  if (isEmpty(profile.mainRole)) {
    const role = normalizeRole(row.role);
    if (role) patch.mainRole = role;
  }
  if (isEmpty(profile.currentRank)) {
    const rank = normalizeRank(row.rank);
    if (rank) patch.currentRank = rank;
  }
  if (Object.keys(patch).length === 0) return;
  patch.updatedAt = Date.now();
  await ctx.db.patch(profile._id, patch);
}

// ---------------------------------------------------------------------------
// Member-facing query: my link status
// ---------------------------------------------------------------------------

export const getMyMemberLinkStatus = query({
  args: {
    clerkUserId: v.string(),
    email: v.optional(v.string()),
    username: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);

    const profile = (await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .unique()) as (ProfileDoc & { ingameNickname?: string; mobileLegendId?: string }) | null;

    // 1. Already linked? (row whose matchedClerkUserId is this user)
    const linkedRow = (await ctx.db
      .query("memberDatabaseRows")
      .withIndex("by_matchedClerkUserId", (q) => q.eq("matchedClerkUserId", clerkUserId))
      .first()) as MemberRowDoc | null;
    if (linkedRow) {
      return { state: "already_linked" as const, linkedRow: safeMemberRow(linkedRow) };
    }

    // 2. Existing claims by this user.
    const claims = await ctx.db
      .query("memberClaims")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .collect();
    const pending = claims.find((c) => c.status === "pending");
    if (pending) {
      const row = (await ctx.db.get(pending.memberDatabaseRowId)) as MemberRowDoc | null;
      return {
        state: "pending_claim" as const,
        claimedRow: row ? safeMemberRow(row) : null,
        matchReason: pending.matchReason,
      };
    }
    const hasRejected = claims.some((c) => c.status === "rejected");

    // 3. Gather candidate rows via indexed exact lookups (no full scan).
    const input = {
      email: args.email,
      username: args.username,
      profileMlbbId: profile?.mobileLegendId,
      profileNickname: profile?.ingameNickname,
    };
    const found = new Map<string, MemberRowDoc>();
    const addAll = (rows: MemberRowDoc[]) => {
      for (const r of rows) found.set(String(r._id), r);
    };
    if (args.email) {
      addAll(
        (await ctx.db
          .query("memberDatabaseRows")
          .withIndex("by_email", (q) => q.eq("email", norm(args.email)))
          .take(10)) as MemberRowDoc[],
      );
    }
    if (args.username) {
      addAll(
        (await ctx.db
          .query("memberDatabaseRows")
          .withIndex("by_plpUsername", (q) => q.eq("plpUsername", args.username!.trim()))
          .take(10)) as MemberRowDoc[],
      );
    }
    if (input.profileMlbbId) {
      // Gather by the normalized primary id (matches rows stored as a
      // plain "28844695") and, as a fallback, the raw trimmed value
      // (matches rows stored exactly as the profile typed it). Both are
      // indexed exact lookups — no full scan.
      const idKey = normalizeMlbbIdKey(input.profileMlbbId);
      const rawKey = input.profileMlbbId.trim();
      for (const key of new Set([idKey, rawKey].filter(Boolean))) {
        addAll(
          (await ctx.db
            .query("memberDatabaseRows")
            .withIndex("by_mlbbId", (q) => q.eq("mlbbId", key))
            .take(10)) as MemberRowDoc[],
        );
      }
    }

    // Drop rows owned by another user.
    const candidates = [...found.values()].filter(
      (r) => !r.matchedClerkUserId || r.matchedClerkUserId === clerkUserId,
    );

    // 4. Strong, auto-linkable, unambiguous?
    const strong = candidates.filter((r) => {
      const reason = strongMatchReason(input, r);
      if (!reason) return false;
      if (r.status === "duplicate" || r.status === "inactive" || r.status === "needs_review")
        return false;
      if (r.status === "claimed" && r.matchedClerkUserId !== clerkUserId) return false;
      return true;
    });
    if (strong.length === 1) {
      return {
        state: "auto_link_available" as const,
        autoLinkRow: safeMemberRow(strong[0]),
        matchReason: strongMatchReason(input, strong[0]),
        confidence: "strong" as const,
      };
    }

    // 5. Any candidates at all → claim flow.
    if (candidates.length > 0) {
      return {
        state: "claim_candidates" as const,
        candidates: candidates.map(safeMemberRow),
      };
    }

    // 6. Nothing — rejected earlier or just manual.
    if (hasRejected) return { state: "claim_rejected" as const };
    return { state: "manual_profile" as const };
  },
});

// ---------------------------------------------------------------------------
// Member-facing mutation: auto-link a strong match
// ---------------------------------------------------------------------------

export const linkMyMemberRow = mutation({
  args: {
    clerkUserId: v.string(),
    memberDatabaseRowId: v.id("memberDatabaseRows"),
    email: v.optional(v.string()),
    username: v.optional(v.string()),
    profileMlbbId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    const row = (await ctx.db.get(args.memberDatabaseRowId)) as MemberRowDoc | null;
    if (!row) throw new ConvexError("Data member tidak ditemukan.");

    // Ownership + status guards.
    if (row.matchedClerkUserId && row.matchedClerkUserId !== clerkUserId) {
      throw new ConvexError("Data member ini sudah diklaim akun lain.");
    }
    if (row.status === "duplicate" || row.status === "inactive") {
      throw new ConvexError("Data member ini tidak bisa disambungkan otomatis. Ajukan klaim.");
    }

    // Server-side re-verify the STRONG exact match (defense-in-depth).
    const reason = strongMatchReason(args, row);
    if (!reason) {
      throw new ConvexError("Kecocokan belum cukup kuat untuk auto-link. Ajukan klaim aja.");
    }

    const profile = (await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .unique()) as ProfileDoc | null;

    const now = Date.now();
    await ctx.db.patch(args.memberDatabaseRowId, {
      status: "claimed",
      matchedClerkUserId: clerkUserId,
      matchedProfileId: profile ? profile._id : undefined,
      updatedAt: now,
    });

    if (profile) await prefillProfileFromRow(ctx, profile, row);

    // Auto-approve any pending self-claim for this row.
    const myClaims = await ctx.db
      .query("memberClaims")
      .withIndex("by_memberDatabaseRowId", (q) =>
        q.eq("memberDatabaseRowId", args.memberDatabaseRowId),
      )
      .collect();
    for (const c of myClaims) {
      if (c.clerkUserId === clerkUserId && c.status === "pending") {
        await ctx.db.patch(c._id, { status: "auto_approved", reviewedAt: now, updatedAt: now });
      }
    }

    return {
      linked: true,
      matchReason: reason,
      profileExists: Boolean(profile),
      prefill: {
        whatsappName: row.displayName?.trim() || undefined,
        ingameNickname: row.mlbbNickname?.trim() || row.plpUsername?.trim() || undefined,
        mobileLegendId: row.mlbbId?.trim() || undefined,
        mainRole: normalizeRole(row.role),
        currentRank: normalizeRank(row.rank),
      },
    };
  },
});

// ---------------------------------------------------------------------------
// Member-facing mutation: request a claim (ambiguous match)
// ---------------------------------------------------------------------------

const claimReasonValidator = v.union(
  v.literal("email"),
  v.literal("mlbbId"),
  v.literal("username"),
  v.literal("nickname"),
  v.literal("manual"),
);

export const requestMemberClaim = mutation({
  args: {
    clerkUserId: v.string(),
    memberDatabaseRowId: v.id("memberDatabaseRows"),
    note: v.optional(v.string()),
    matchReason: v.optional(claimReasonValidator),
    confidence: v.optional(v.string()),
    requesterName: v.optional(v.string()),
    requesterEmail: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    const row = (await ctx.db.get(args.memberDatabaseRowId)) as MemberRowDoc | null;
    if (!row) throw new ConvexError("Data member tidak ditemukan.");
    if (row.matchedClerkUserId && row.matchedClerkUserId !== clerkUserId) {
      throw new ConvexError("Data member ini sudah diklaim akun lain.");
    }

    // Idempotent: a pending claim by this user for this row stays as-is.
    const existing = await ctx.db
      .query("memberClaims")
      .withIndex("by_memberDatabaseRowId", (q) =>
        q.eq("memberDatabaseRowId", args.memberDatabaseRowId),
      )
      .collect();
    const mine = existing.find((c) => c.clerkUserId === clerkUserId && c.status === "pending");
    if (mine) return { pending: true, claimId: mine._id };

    const now = Date.now();
    const claimId = await ctx.db.insert("memberClaims", {
      memberDatabaseRowId: args.memberDatabaseRowId,
      clerkUserId,
      status: "pending",
      matchReason: args.matchReason ?? "manual",
      confidence: args.confidence,
      note: args.note?.slice(0, 500),
      requesterName: args.requesterName?.slice(0, 120),
      requesterEmailMasked: maskEmail(args.requesterEmail) ?? undefined,
      requestedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    return { pending: true, claimId };
  },
});

// ---------------------------------------------------------------------------
// Admin query: pending claims
// ---------------------------------------------------------------------------

export const listPendingMemberClaims = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const claims = await ctx.db
      .query("memberClaims")
      .withIndex("by_status", (q) => q.eq("status", "pending"))
      .order("desc")
      .take(100);

    const out = [];
    for (const claim of claims) {
      const row = (await ctx.db.get(claim.memberDatabaseRowId)) as MemberRowDoc | null;
      out.push({
        _id: claim._id,
        requesterName: claim.requesterName ?? null,
        requesterEmailMasked: claim.requesterEmailMasked ?? null,
        matchReason: claim.matchReason,
        confidence: claim.confidence ?? null,
        note: claim.note ?? null,
        requestedAt: claim.requestedAt,
        // Admin context: safe preview + (admin-only) email of the row.
        row: safeClaimRow(row),
      });
    }
    return out;
  },
});

// ---------------------------------------------------------------------------
// Admin query: claimed rows, using the same source of truth as the Claimed stat
// ---------------------------------------------------------------------------

export const listClaimedMemberRows = query({
  args: { adminToken: v.string(), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const limit = Math.min(Math.max(args.limit ?? 5000, 1), 5000);
    const rows = (await ctx.db
      .query("memberDatabaseRows")
      .withIndex("by_status", (q) => q.eq("status", "claimed"))
      .take(limit)) as MemberRowDoc[];

    const out = [];
    for (const row of rows) {
      const profile = await getProfileForClaimedRow(ctx, row);
      const claims = await ctx.db
        .query("memberClaims")
        .withIndex("by_memberDatabaseRowId", (q) => q.eq("memberDatabaseRowId", row._id as never))
        .collect();
      const approvedClaim =
        claims
          .filter((claim) => claim.status === "approved" || claim.status === "auto_approved")
          .sort((a, b) => (b.reviewedAt ?? b.updatedAt) - (a.reviewedAt ?? a.updatedAt))[0] ?? null;
      const profileInfo = safeProfile(profile);

      out.push({
        memberRowId: row._id,
        memberName: row.displayName ?? null,
        plpUsername: row.plpUsername ?? null,
        mlbbName: row.mlbbNickname ?? null,
        mlbbId: row.mlbbId ?? null,
        city: row.city ?? null,
        province: row.province ?? null,
        claimedAt: approvedClaim?.reviewedAt ?? row.updatedAt ?? null,
        claimedByDisplayName: profileInfo.displayName,
        claimedByUsername: profileInfo.username,
        claimedByAvatarUrl: profileInfo.avatarUrl,
        claimMethod:
          approvedClaim?.status === "auto_approved"
            ? "auto_match"
            : approvedClaim?.status === "approved"
              ? "admin_approved"
              : "legacy/imported",
        status: "claimed" as const,
      });
    }

    return {
      total: rows.length,
      capped: rows.length >= limit,
      rows: out,
    };
  },
});

// ---------------------------------------------------------------------------
// Admin query: rejected claims history
// ---------------------------------------------------------------------------

export const listRejectedMemberClaims = query({
  args: { adminToken: v.string(), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const limit = Math.min(Math.max(args.limit ?? 100, 1), 500);
    const claims = await ctx.db
      .query("memberClaims")
      .withIndex("by_status", (q) => q.eq("status", "rejected"))
      .order("desc")
      .take(limit);

    const out = [];
    for (const claim of claims) {
      const row = (await ctx.db.get(claim.memberDatabaseRowId)) as MemberRowDoc | null;
      const profile = await getProfileForClaimedRow(ctx, {
        _id: claim.memberDatabaseRowId,
        status: "claimed",
        matchedClerkUserId: claim.clerkUserId,
      });
      const profileInfo = safeProfile(profile);
      out.push({
        _id: claim._id,
        requesterName: claim.requesterName ?? profileInfo.displayName,
        requesterEmailMasked: claim.requesterEmailMasked ?? null,
        claimedByDisplayName: profileInfo.displayName,
        claimedByUsername: profileInfo.username,
        claimedByAvatarUrl: profileInfo.avatarUrl,
        matchReason: claim.matchReason,
        confidence: claim.confidence ?? null,
        note: claim.note ?? null,
        adminNote: claim.adminNote ?? null,
        requestedAt: claim.requestedAt,
        rejectedAt: claim.reviewedAt ?? null,
        row: safeClaimRow(row),
      });
    }
    return out;
  },
});

// ---------------------------------------------------------------------------
// Admin mutation: approve / reject a claim
// ---------------------------------------------------------------------------

export const reviewMemberClaim = mutation({
  args: {
    adminToken: v.string(),
    claimId: v.id("memberClaims"),
    decision: v.union(v.literal("approved"), v.literal("rejected")),
    adminNote: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const claim = await ctx.db.get(args.claimId);
    if (!claim) throw new ConvexError("Klaim tidak ditemukan.");
    if (claim.status !== "pending") throw new ConvexError("Klaim ini sudah diproses.");

    const now = Date.now();
    const reviewedBy = session.label ?? "admin";

    if (args.decision === "rejected") {
      await ctx.db.patch(args.claimId, {
        status: "rejected",
        reviewedAt: now,
        reviewedBy,
        adminNote: args.adminNote?.slice(0, 500),
        updatedAt: now,
      });
      await logMemberDatabaseAudit(ctx, {
        action: "claim_rejected",
        actorLabel: reviewedBy,
        claimId: args.claimId,
        memberDatabaseRowId: claim.memberDatabaseRowId,
        metadata: { clerkUserId: claim.clerkUserId, adminNote: args.adminNote ?? null },
      });
      return { ok: true, decision: "rejected" as const };
    }

    // Approved → link the row to the requester.
    const row = (await ctx.db.get(claim.memberDatabaseRowId)) as MemberRowDoc | null;
    if (!row) throw new ConvexError("Data member tidak ditemukan.");
    if (row.matchedClerkUserId && row.matchedClerkUserId !== claim.clerkUserId) {
      throw new ConvexError("Data member sudah diklaim akun lain. Tolak klaim ini.");
    }

    const profile = (await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", claim.clerkUserId))
      .unique()) as ProfileDoc | null;

    await ctx.db.patch(claim.memberDatabaseRowId, {
      status: "claimed",
      matchedClerkUserId: claim.clerkUserId,
      matchedProfileId: profile ? profile._id : undefined,
      updatedAt: now,
    });
    if (profile) await prefillProfileFromRow(ctx, profile, row);

    await ctx.db.patch(args.claimId, {
      status: "approved",
      reviewedAt: now,
      reviewedBy,
      adminNote: args.adminNote?.slice(0, 500),
      updatedAt: now,
    });

    // Close other pending claims for the same row.
    const siblings = await ctx.db
      .query("memberClaims")
      .withIndex("by_memberDatabaseRowId", (q) =>
        q.eq("memberDatabaseRowId", claim.memberDatabaseRowId),
      )
      .collect();
    for (const sib of siblings) {
      if (sib._id !== args.claimId && sib.status === "pending") {
        await ctx.db.patch(sib._id, {
          status: "rejected",
          reviewedAt: now,
          reviewedBy,
          adminNote: "Otomatis ditolak: data sudah diklaim user lain.",
          updatedAt: now,
        });
      }
    }

    await logMemberDatabaseAudit(ctx, {
      action: "claim_approved",
      actorLabel: reviewedBy,
      claimId: args.claimId,
      memberDatabaseRowId: claim.memberDatabaseRowId,
      metadata: { clerkUserId: claim.clerkUserId, adminNote: args.adminNote ?? null },
    });

    return { ok: true, decision: "approved" as const };
  },
});
