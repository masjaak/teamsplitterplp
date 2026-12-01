import { mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { requireAdminCapability } from "./admin_auth";
import { requireCurrentClerkUserId } from "./authz";
import { TEXT_LIMITS, normalizePlainText, validateUsername } from "./lib/securityText";
import { PUBLIC_REVIEW_ROLE_LABELS } from "./lib/publicReviewRoles";
import {
  buildApprovedReviewPatch,
  buildBlockedReviewPatch,
  buildRejectedReviewPatch,
  buildReviewMutationResult,
  buildSecurityFlaggedReviewPatch,
  buildSubmittedReviewPatch,
} from "./lib/publicReviewState";
import {
  detectReviewSecurity,
  getAdminReviewStatus,
  getStoredReviewStatus,
  isPublicReviewEligible,
  toAdminReviewPayload,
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
      .map(toPublicReviewPayload);
  },
});

export const pendingCount = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdminCapability(ctx, adminToken, "review_approval");
    const rows = await ctx.db.query("publicReviews")
      .withIndex("by_status", (q) => q.eq("status", "pending"))
      .collect();
    // A reviewer profile can only turn "pending" into "blocked", so only pending rows need it.
    const candidates = rows.filter((row) => getAdminReviewStatus(row) === "pending");
    const withProfiles = await Promise.all(
      candidates.map(async (row) => {
        const profile = await ctx.db
          .query("profiles")
          .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", row.clerkUserId))
          .first();
        return getAdminReviewStatus({
          ...row,
          reviewerModerationStatus: profile?.moderationStatus,
        });
      }),
    );
    return withProfiles.filter((status) => status === "pending").length;
  },
});

export const listForAdmin = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdminCapability(ctx, adminToken, "review_approval");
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
      .map(({ row, profile, avatarUrl }) =>
        toAdminReviewPayload(
          {
            ...row,
            avatarUrl,
          },
          { reviewerModerationStatus: profile?.moderationStatus },
        ),
      );
  },
});

export const setStatus = mutation({
  args: {
    adminToken: v.string(),
    reviewId: v.id("publicReviews"),
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("rejected"),
      v.literal("security_flagged"),
    ),
  },
  handler: async (ctx, { adminToken, reviewId, status }) => {
    const { session } = await requireAdminCapability(ctx, adminToken, "review_approval");
    const row = await ctx.db.get(reviewId);
    if (!row) throw new ConvexError("Review tidak ditemukan.");
    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", row.clerkUserId))
      .first();
    const securityReason = row.securityReason ?? detectReviewSecurity(row);
    const currentAdminStatus = getAdminReviewStatus({
      ...row,
      reviewerModerationStatus: profile?.moderationStatus,
    });
    if (currentAdminStatus === "blocked") {
      throw new ConvexError(
        "User ini sedang diblokir. Buka blokir user dulu sebelum moderasi review.",
      );
    }
    if (status === "approved" && (row.securityFlagged === true || Boolean(securityReason))) {
      await ctx.db.patch(reviewId, {
        status: "security_flagged",
        securityFlagged: true,
        securityReason: securityReason ?? "suspicious text",
        isVisible: false,
        active: false,
        updatedAt: Date.now(),
      });
      throw new ConvexError("Review ini terdeteksi berisiko dan tidak bisa di-approve.");
    }
    const now = Date.now();
    if (status === "approved") {
      await ctx.db.patch(
        reviewId,
        buildApprovedReviewPatch({
          now,
          moderatedBy: session.label ?? "admin",
        }),
      );
      const updated = await ctx.db.get(reviewId);
      const adminStatus = updated
        ? getAdminReviewStatus({
            ...updated,
            reviewerModerationStatus: profile?.moderationStatus,
          })
        : undefined;
      if (adminStatus !== "approved") {
        throw new ConvexError("Review belum masuk status approved.");
      }
      return buildReviewMutationResult(String(reviewId), "approved");
    }
    if (status === "rejected") {
      await ctx.db.patch(
        reviewId,
        buildRejectedReviewPatch({
          now,
          moderatedBy: session.label ?? "admin",
          rejectedReason: row.rejectedReason,
        }),
      );
      const updated = await ctx.db.get(reviewId);
      const adminStatus = updated
        ? getAdminReviewStatus({
            ...updated,
            reviewerModerationStatus: profile?.moderationStatus,
          })
        : undefined;
      if (adminStatus !== "rejected") {
        throw new ConvexError("Review belum masuk status rejected.");
      }
      return buildReviewMutationResult(String(reviewId), "rejected");
    }
    await ctx.db.patch(
      reviewId,
      buildSecurityFlaggedReviewPatch({
        now,
        moderatedBy: session.label ?? "admin",
        securityReason: securityReason ?? "suspicious text",
      }),
    );
    const updated = await ctx.db.get(reviewId);
    const adminStatus = updated
      ? getAdminReviewStatus({
          ...updated,
          reviewerModerationStatus: profile?.moderationStatus,
        })
      : undefined;
    if (adminStatus !== "security_flagged") {
      throw new ConvexError("Review belum masuk status security_flagged.");
    }
    return buildReviewMutationResult(String(reviewId), "security_flagged");
  },
});

export const setVisibility = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("publicReviews"),
    isVisible: v.boolean(),
  },
  handler: async (ctx, { adminToken, id, isVisible }) => {
    await requireAdminCapability(ctx, adminToken, "review_approval");
    const row = await ctx.db.get(id);
    if (!row) throw new ConvexError("Review tidak ditemukan.");
    if (isVisible && (row.securityFlagged === true || detectReviewSecurity(row))) {
      throw new ConvexError("Review ini terdeteksi berisiko dan tidak bisa ditampilkan.");
    }
    if (isVisible && getStoredReviewStatus(row) !== "approved") {
      throw new ConvexError("Hanya review approved yang boleh ditampilkan.");
    }
    await ctx.db.patch(id, {
      isVisible,
      active: isVisible,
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
    await requireAdminCapability(ctx, adminToken, "review_approval");
    const row = await ctx.db.get(id);
    if (!row) throw new ConvexError("Review tidak ditemukan.");
    const cleanRoleLabel = normalizePlainText(roleLabel, TEXT_LIMITS.roleLabel);
    if (!isAllowedRoleLabel(cleanRoleLabel)) {
      throw new ConvexError("Role label tidak valid.");
    }
    const securityReason = detectReviewSecurity({ ...row, roleLabel: cleanRoleLabel });
    if (securityReason) {
      const nextStatus =
        row.status === "rejected" || row.status === "blocked" ? row.status : "security_flagged";
      await ctx.db.patch(id, {
        roleLabel: cleanRoleLabel,
        status: nextStatus,
        securityFlagged: true,
        securityReason,
        isVisible: false,
        active: false,
        updatedAt: Date.now(),
      });
      throw new ConvexError("Role label terdeteksi berisiko dan review disembunyikan.");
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
    reviewId: v.id("publicReviews"),
    moderationStatus: v.union(
      v.literal("normal"),
      v.literal("security_review"),
      v.literal("blocked"),
    ),
  },
  handler: async (ctx, { adminToken, reviewId, moderationStatus }) => {
    const { session } = await requireAdminCapability(ctx, adminToken, "review_approval");
    const review = await ctx.db.get(reviewId);
    if (!review) throw new ConvexError("Review tidak ditemukan.");
    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", review.clerkUserId))
      .first();
    const now = Date.now();
    if (profile) {
      try {
        await ctx.db.patch(profile._id, {
          moderationStatus,
          updatedAt: now,
          ...(moderationStatus !== "normal" ? { lastSecurityFlagAt: now } : {}),
        });
      } catch {
        // Best-effort mirror into profiles; the review moderation change
        // itself still needs to succeed even if the profile patch fails.
      }
    }
    const affectedReviews =
      moderationStatus === "blocked"
        ? await ctx.db
            .query("publicReviews")
            .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", review.clerkUserId))
            .collect()
        : [];
    if (moderationStatus === "blocked") {
      const reviewsToBlock = affectedReviews.length > 0 ? affectedReviews : [review];
      await Promise.all(
        reviewsToBlock.map((row) =>
          ctx.db.patch(
            row._id,
            buildBlockedReviewPatch({
              now,
              moderatedBy: session.label ?? "admin",
              blockedReason: row.blockedReason ?? "Blocked by moderation.",
            }),
          ),
        ),
      );
      const sourceAfter = await ctx.db.get(reviewId);
      const sourceAdminStatus = sourceAfter
        ? getAdminReviewStatus({
            ...sourceAfter,
            reviewerModerationStatus: profile ? moderationStatus : undefined,
          })
        : undefined;
      const affectedReviewIds = reviewsToBlock.map((row) => String(row._id));
      if (sourceAdminStatus !== "blocked" || !affectedReviewIds.includes(String(reviewId))) {
        throw new ConvexError("Review belum masuk status blocked.");
      }
      return {
        ok: true as const,
        sourceReviewId: String(reviewId),
        reviewId: String(reviewId),
        moderationStatus,
        blockedUser: true,
        affectedReviewIds,
        adminStatus: "blocked" as const,
      };
    }
    return {
      ok: true as const,
      sourceReviewId: String(reviewId),
      reviewId: String(reviewId),
      id: profile ? String(profile._id) : String(reviewId),
      moderationStatus,
      blockedUser: false,
      affectedReviewIds: affectedReviews.map((row) => String(row._id)),
      adminStatus: undefined,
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

    if (!clerkUserId) throw new ConvexError("User tidak valid.");
    if (!displayName) throw new ConvexError("Display name wajib diisi.");
    if (!CURATED_ROLE_LABELS.has(roleLabel)) throw new ConvexError("Role label tidak valid.");
    if (reviewText.length < 12) throw new ConvexError("Review minimal 12 karakter.");
    if (!args.consentPublic) throw new ConvexError("Consent publik wajib dicentang.");

    const now = Date.now();
    const securityReason = detectReviewSecurity({
      displayName,
      publicTag: args.publicTag ?? publicTag,
      roleLabel,
      reviewText,
    });
    if (args.publicTag && !publicTag && !securityReason) {
      throw new ConvexError("Username publik tidak valid.");
    }
    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .first();
    if (profile?.moderationStatus === "blocked") {
      throw new ConvexError("User diblokir dari review publik.");
    }
    if (securityReason) await markProfileSecurityReview(ctx, clerkUserId, now);
    const existing = await ctx.db
      .query("publicReviews")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .first();

    const patch = buildSubmittedReviewPatch({
      displayName,
      publicTag,
      avatarUrl,
      roleLabel,
      reviewText,
      securityReason,
      now,
    });

    if (existing) {
      await ctx.db.patch(existing._id, patch);
      return buildReviewMutationResult(String(existing._id), patch.status);
    }

    const id = await ctx.db.insert("publicReviews", {
      clerkUserId,
      ...patch,
      createdAt: now,
    });

    return buildReviewMutationResult(String(id), patch.status);
  },
});
