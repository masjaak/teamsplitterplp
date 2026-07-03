import { mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { requireAdmin } from "./admin_auth";
import { requireCurrentClerkUserId } from "./authz";
import { TEXT_LIMITS, normalizePlainText, validateUsername } from "./lib/securityText";
import { PUBLIC_REVIEW_ROLE_LABELS } from "./lib/publicReviewRoles";
import {
  detectReviewSecurity,
  getAdminReviewStatus,
  isPublicReviewEligible,
  toPublicReviewPayload,
} from "./lib/publicReviewModeration";

const CURATED_ROLE_LABELS = new Set<string>(PUBLIC_REVIEW_ROLE_LABELS);
const LEGACY_ROLE_LABELS = new Set([
  "Member PLP",
  "Captain Team",
  "Admin Turnamen",
  "Roamer Rumahan",
  "Jungler Pulang Kerja",
  "Admin PLP",
]);

function isAllowedRoleLabel(value: string) {
  return CURATED_ROLE_LABELS.has(value) || LEGACY_ROLE_LABELS.has(value);
}

function cleanPublicTag(value: string | undefined) {
  const tag = normalizePlainText(value ?? "", TEXT_LIMITS.username);
  if (!tag) return undefined;
  const username = tag.startsWith("@") ? tag.slice(1) : tag;
  const valid = validateUsername(username);
  return valid.ok ? `@${valid.value}` : undefined;
}

function cleanAvatarUrl(value: string | undefined) {
  const raw = normalizePlainText(value ?? "", 300);
  if (!raw) return undefined;
  return /^https:\/\/[^\s<>"']+$/i.test(raw) ? raw : undefined;
}

async function markProfileSecurityReview(ctx: MutationCtx, clerkUserId: string, now: number) {
  const profile = await ctx.db
    .query("profiles")
    .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
    .first();
  if (!profile) return;
  await ctx.db.patch(profile._id, {
    moderationStatus: profile.moderationStatus === "blocked" ? "blocked" : "security_review",
    securityFlagCount: (profile.securityFlagCount ?? 0) + 1,
    lastSecurityFlagAt: now,
    updatedAt: now,
  });
}

export const listApproved = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("publicReviews")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .order("desc")
      .collect();

    const publicRows: Array<(typeof rows)[number] & { avatarUrl?: string }> = [];
    for (const row of rows) {
      const profile = await ctx.db
        .query("profiles")
        .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", row.clerkUserId))
        .first();
      if (
        isPublicReviewEligible({
          ...row,
          reviewerModerationStatus: profile?.moderationStatus,
        })
      ) {
        publicRows.push({
          ...row,
          avatarUrl: cleanAvatarUrl(row.avatarUrl) ?? cleanAvatarUrl(profile?.avatar),
        });
      }
    }

    return publicRows
      .sort(
        (a, b) =>
          (b.approvedAt ?? b.updatedAt ?? b.createdAt) -
          (a.approvedAt ?? a.updatedAt ?? a.createdAt),
      )
      .slice(0, 20)
      .map(toPublicReviewPayload);
  },
});

export const pendingCount = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const rows = await ctx.db
      .query("publicReviews")
      .withIndex("by_status", (q) => q.eq("status", "pending"))
      .collect();
    return rows.filter((row) => row.securityFlagged !== true).length;
  },
});

export const listForAdmin = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const rows = await ctx.db.query("publicReviews").collect();
    const withProfiles = await Promise.all(
      rows.map(async (row) => {
        const profile = await ctx.db
          .query("profiles")
          .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", row.clerkUserId))
          .first();
        return {
          row,
          profile,
          avatarUrl: cleanAvatarUrl(row.avatarUrl) ?? cleanAvatarUrl(profile?.avatar),
        };
      }),
    );
    return withProfiles
      .sort((a, b) => b.row.updatedAt - a.row.updatedAt)
      .slice(0, 30)
      .map(({ row, profile, avatarUrl }) => {
        const securityReason = detectReviewSecurity(row);
        const adminStatus = getAdminReviewStatus({
          ...row,
          reviewerModerationStatus: profile?.moderationStatus,
        });
        return {
          _id: String(row._id),
          id: String(row._id),
          reviewId: String(row._id),
          displayName: row.displayName,
          publicTag: row.publicTag,
          avatarUrl,
          roleLabel: row.roleLabel,
          reviewText: row.reviewText,
          consentPublic: row.consentPublic,
          status: row.status,
          adminStatus,
          isVisible: row.isVisible !== false,
          securityFlagged: row.securityFlagged === true || Boolean(securityReason),
          securityReason: row.securityReason ?? securityReason,
          rejectedReason: row.rejectedReason,
          moderatedAt: row.moderatedAt,
          approvedAt: row.approvedAt,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        };
      });
  },
});

export const setStatus = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("publicReviews"),
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("rejected"),
      v.literal("security_flagged"),
    ),
  },
  handler: async (ctx, { adminToken, id, status }) => {
    const session = await requireAdmin(ctx, adminToken);
    const row = await ctx.db.get(id);
    if (!row) throw new Error("Review tidak ditemukan.");
    const securityReason = detectReviewSecurity(row);
    if (status === "approved" && (row.securityFlagged === true || securityReason)) {
      await ctx.db.patch(id, {
        status: "security_flagged",
        securityFlagged: true,
        securityReason: row.securityReason ?? securityReason ?? "suspicious text",
        isVisible: false,
        updatedAt: Date.now(),
      });
      throw new Error("Review ini terdeteksi berisiko dan tidak bisa di-approve.");
    }
    const now = Date.now();
    await ctx.db.patch(id, {
      status,
      securityFlagged: status === "security_flagged" ? true : row.securityFlagged,
      ...(status === "rejected"
        ? {
            isVisible: false,
            moderatedAt: now,
            moderatedBy: session.label ?? "admin",
            rejectedReason: row.rejectedReason ?? "Rejected by moderation.",
          }
        : {}),
      updatedAt: now,
      ...(status === "approved" ? { approvedAt: now, isVisible: true } : {}),
      ...(status !== "approved" ? { isVisible: false } : {}),
    });
    return { id: String(id), reviewId: String(id), status, adminStatus: status };
  },
});

export const setVisibility = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("publicReviews"),
    isVisible: v.boolean(),
  },
  handler: async (ctx, { adminToken, id, isVisible }) => {
    await requireAdmin(ctx, adminToken);
    const row = await ctx.db.get(id);
    if (!row) throw new Error("Review tidak ditemukan.");
    if (isVisible && (row.securityFlagged === true || detectReviewSecurity(row))) {
      throw new Error("Review ini terdeteksi berisiko dan tidak bisa ditampilkan.");
    }
    await ctx.db.patch(id, {
      isVisible,
      updatedAt: Date.now(),
    });
    return { id: String(id), isVisible };
  },
});

export const setRoleLabel = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("publicReviews"),
    roleLabel: v.string(),
  },
  handler: async (ctx, { adminToken, id, roleLabel }) => {
    await requireAdmin(ctx, adminToken);
    const row = await ctx.db.get(id);
    if (!row) throw new Error("Review tidak ditemukan.");
    const cleanRoleLabel = normalizePlainText(roleLabel, TEXT_LIMITS.roleLabel);
    if (!isAllowedRoleLabel(cleanRoleLabel)) throw new Error("Role label tidak valid.");
    const securityReason = detectReviewSecurity({ ...row, roleLabel: cleanRoleLabel });
    if (securityReason) {
      await ctx.db.patch(id, {
        roleLabel: cleanRoleLabel,
        status: "security_flagged",
        securityFlagged: true,
        securityReason,
        isVisible: false,
        updatedAt: Date.now(),
      });
      throw new Error("Role label terdeteksi berisiko dan review disembunyikan.");
    }
    await ctx.db.patch(id, {
      roleLabel: cleanRoleLabel,
      updatedAt: Date.now(),
    });
    return { id: String(id), roleLabel: cleanRoleLabel };
  },
});

export const setReviewerModerationStatus = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("publicReviews"),
    moderationStatus: v.union(
      v.literal("normal"),
      v.literal("security_review"),
      v.literal("blocked"),
    ),
  },
  handler: async (ctx, { adminToken, id, moderationStatus }) => {
    const session = await requireAdmin(ctx, adminToken);
    const review = await ctx.db.get(id);
    if (!review) throw new Error("Review tidak ditemukan.");
    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", review.clerkUserId))
      .first();
    if (!profile) throw new Error("Profil user tidak ditemukan.");
    const now = Date.now();
    await ctx.db.patch(profile._id, {
      moderationStatus,
      updatedAt: now,
      ...(moderationStatus !== "normal" ? { lastSecurityFlagAt: now } : {}),
    });
    const affectedReviews =
      moderationStatus === "blocked"
        ? await ctx.db
            .query("publicReviews")
            .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", review.clerkUserId))
            .collect()
        : [];
    if (moderationStatus === "blocked") {
      await Promise.all(
        affectedReviews.map((row) =>
          ctx.db.patch(row._id, {
            status: "rejected",
            isVisible: false,
            securityFlagged: row.securityFlagged,
            securityReason: row.securityReason ?? "User blocked by moderation.",
            moderatedAt: now,
            moderatedBy: session.label ?? "admin",
            rejectedReason: "blocked_user",
            updatedAt: now,
          }),
        ),
      );
    }
    return {
      id: String(profile._id),
      moderationStatus,
      blockedUser: moderationStatus === "blocked",
      affectedReviewIds: affectedReviews.map((row) => String(row._id)),
      adminStatus: moderationStatus === "blocked" ? "blocked" : undefined,
    };
  },
});

export const submit = mutation({
  args: {
    clerkUserId: v.string(),
    displayName: v.string(),
    publicTag: v.optional(v.string()),
    avatarUrl: v.optional(v.string()),
    roleLabel: v.string(),
    reviewText: v.string(),
    consentPublic: v.boolean(),
  },
  handler: async (ctx, args) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    const displayName = normalizePlainText(args.displayName, TEXT_LIMITS.displayName);
    const publicTag = cleanPublicTag(args.publicTag);
    const avatarUrl = cleanAvatarUrl(args.avatarUrl);
    const roleLabel = normalizePlainText(args.roleLabel, TEXT_LIMITS.roleLabel);
    const reviewText = normalizePlainText(args.reviewText, TEXT_LIMITS.reviewText);

    if (!clerkUserId) throw new Error("User tidak valid.");
    if (!displayName) throw new Error("Display name wajib diisi.");
    if (!CURATED_ROLE_LABELS.has(roleLabel)) throw new Error("Role label tidak valid.");
    if (reviewText.length < 12) throw new Error("Review minimal 12 karakter.");
    if (!args.consentPublic) throw new Error("Consent publik wajib dicentang.");

    const now = Date.now();
    const securityReason = detectReviewSecurity({
      displayName,
      publicTag: args.publicTag ?? publicTag,
      roleLabel,
      reviewText,
    });
    if (args.publicTag && !publicTag && !securityReason) {
      throw new Error("Username publik tidak valid.");
    }
    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .first();
    if (profile?.moderationStatus === "blocked") {
      throw new Error("User diblokir dari review publik.");
    }
    if (securityReason) await markProfileSecurityReview(ctx, clerkUserId, now);
    const existing = await ctx.db
      .query("publicReviews")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .first();

    const patch = {
      displayName,
      ...(publicTag ? { publicTag } : {}),
      avatarUrl,
      roleLabel,
      reviewText,
      consentPublic: true,
      status: securityReason ? ("security_flagged" as const) : ("pending" as const),
      isVisible: false,
      securityFlagged: Boolean(securityReason),
      securityReason,
      updatedAt: now,
    };

    if (existing) {
      await ctx.db.patch(existing._id, patch);
      return { id: String(existing._id), status: patch.status };
    }

    const id = await ctx.db.insert("publicReviews", {
      clerkUserId,
      ...patch,
      createdAt: now,
    });

    return { id: String(id), status: patch.status };
  },
});
