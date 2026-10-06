import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requireAdmin } from "./admin_auth";
import { requireCurrentClerkUserId } from "./authz";
import { evaluateCommunityInviteRecipient, resolveCampaignAvailability } from "./communityInvites";
import { enqueueHermesOperationalEvent } from "./hermesOps";
import {
  canReceiveVerificationNotification,
  createAdminOperationalNotifications,
  createNotification,
  notificationIsExpired,
  resolveAdminOperationalNotifications,
} from "./notifications";
import { applyMemberVerificationAction } from "./lib/profileVerificationActions";
import { hasCompleteVerificationSubmission } from "./lib/profileMembershipPolicy";
import { enqueueWhatsAppReconciliation, isPrivilegedClerkUser } from "./lib/profileMemberWorkflow";

export const JOIN_CLAIM_STATUSES = ["pending", "confirmed", "rejected"] as const;
export type JoinClaimStatus = (typeof JOIN_CLAIM_STATUSES)[number];

// Stage 3 lifecycle: none -> pending -> confirmed/rejected, with one allowed
// retry path rejected -> pending. Confirmed is terminal until a future Stage 4.
const claimTransitions: Record<JoinClaimStatus, readonly JoinClaimStatus[]> = {
  pending: ["confirmed", "rejected"],
  confirmed: [],
  rejected: ["pending"],
};

export function joinClaimCanTransition(from: JoinClaimStatus, to: JoinClaimStatus) {
  return claimTransitions[from].includes(to);
}

export const JOIN_CLAIM_RESUBMISSION_COOLDOWN_MS = 5 * 60 * 1000;
const ADMIN_PAGE_SIZE_MAX = 50;
const CLAIM_SUMMARY_LIMIT = 500;
const NEEDS_REVIEW_STATUS_LIMIT = 2_000;

type Claim = Doc<"communityInviteJoinClaims">;
type ClaimStatus = Claim["status"];
type ClaimContext = {
  profile: Doc<"profiles">;
  notification: Doc<"userNotifications">;
  recipient: Doc<"notificationCampaignRecipients">;
  campaign: Doc<"notificationCampaigns">;
};

const claimStatusValidator = v.union(
  v.literal("pending"),
  v.literal("confirmed"),
  v.literal("rejected"),
);

function unavailableClaim(): never {
  throw new ConvexError("Klaim tidak tersedia untuk undangan ini.");
}

function inactiveClaim(): never {
  throw new ConvexError("Undangan sudah tidak aktif.");
}

function safeReviewNote(value: string) {
  const clean = value.trim();
  if (
    clean.length < 5 ||
    clean.length > 300 ||
    /<\/?[a-z][^>]*>/i.test(clean) ||
    /\b(?:https?:\/\/|www\.)/i.test(clean)
  ) {
    throw new ConvexError("Catatan review tidak valid.");
  }
  return clean;
}

function statusOf(claim: Claim): JoinClaimStatus {
  return claim.status as JoinClaimStatus;
}

function memberBlocksApproval(profile: Doc<"profiles">) {
  return (
    profile.memberStatus === "banned" ||
    profile.memberStatus === "rejected" ||
    profile.moderationStatus === "blocked" ||
    profile.moderationStatus === "security_review" ||
    profile.participationStatus !== "active"
  );
}

function claimProjection(claim: Claim) {
  return {
    status: statusOf(claim),
    attemptCount: claim.attemptCount,
    claimedAt: claim.claimedAt,
    lastClaimedAt: claim.lastClaimedAt,
    reviewedAt: claim.reviewedAt ?? null,
    reviewNote: claim.reviewNote ?? null,
  };
}

function campaignIsActive(campaign: Doc<"notificationCampaigns">, profile: Doc<"profiles">) {
  return (
    resolveCampaignAvailability({
      campaignStatus: campaign.status,
      expiresAt: campaign.expiresAt,
      now: Date.now(),
      isOwner: true,
      recipientEligible: evaluateCommunityInviteRecipient(profile).status === "eligible",
    }) === "active"
  );
}

async function controlledClaimGate(ctx: QueryCtx | MutationCtx) {
  const settings = await ctx.db
    .query("communityInviteSettings")
    .withIndex("by_key", (q) => q.eq("key", "community_invite"))
    .unique();
  return (settings?.mode ?? "controlled_test") === "controlled_test";
}

async function controlledApprovalGate(
  ctx: QueryCtx | MutationCtx,
  profileId: Id<"profiles">,
) {
  const settings = await ctx.db
    .query("communityInviteSettings")
    .withIndex("by_key", (q) => q.eq("key", "community_invite"))
    .unique();
  return (
    settings?.mode === "controlled_test" &&
    (settings.controlledProfileIds ?? []).some((id) => id === profileId)
  );
}

async function currentClaimContext(
  ctx: QueryCtx | MutationCtx,
  notificationId: Id<"userNotifications">,
): Promise<ClaimContext | null> {
  const clerkUserId = await requireCurrentClerkUserId(ctx);
  const [profile, notification] = await Promise.all([
    ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .unique(),
    ctx.db.get(notificationId),
  ]);
  if (
    !profile ||
    !notification ||
    notification.recipientClerkUserId !== clerkUserId ||
    notification.type !== "community_invite" ||
    notification.actionType !== "community_invite" ||
    notificationIsExpired(notification)
  ) {
    return null;
  }
  if (await isPrivilegedClerkUser(ctx, profile.clerkUserId)) return null;
  const recipient = await ctx.db
    .query("notificationCampaignRecipients")
    .withIndex("by_notificationId", (q) => q.eq("notificationId", notificationId))
    .unique();
  if (
    !recipient ||
    recipient.recipientClerkUserId !== clerkUserId ||
    recipient.profileId !== profile._id ||
    !recipient.ctaClickedAt
  ) {
    return null;
  }
  const campaign = await ctx.db.get(recipient.campaignId);
  if (!campaign || campaign.type !== "community_invite") return null;
  return { profile, notification, recipient, campaign };
}

async function appendClaimAudit(
  ctx: MutationCtx,
  claim: Claim,
  action: Doc<"communityInviteJoinClaimAuditLogs">["action"],
  actorType: "member" | "admin",
  actorLabel?: string,
  reviewNote?: string,
) {
  await ctx.db.insert("communityInviteJoinClaimAuditLogs", {
    claimId: claim._id,
    campaignId: claim.campaignId,
    campaignRecipientId: claim.campaignRecipientId,
    action,
    actorType,
    actorLabel,
    attemptCount: claim.attemptCount,
    reviewNote,
    createdAt: Date.now(),
  });
}

async function notifyAdminNewJoinClaim(ctx: MutationCtx, claim: Claim, profile: Doc<"profiles">) {
  const cleanName = profile.displayName?.trim();
  const safeName = cleanName && !/[<>\u0000-\u001f\u007f]/.test(cleanName) ? cleanName : "Member";
  const deepLink = `/admin/member-verification?section=needs&view=claims&claimId=${String(claim._id)}`;
  const dedupeKey = `join-claim:${String(claim._id)}:attempt:${claim.attemptCount}`;
  const result = await createAdminOperationalNotifications(ctx, {
    title: "Member mengaku sudah bergabung",
    body: `${safeName} mengonfirmasi bahwa ia sudah masuk grup.`,
    action: {
      kind: "internal_route",
      label: "Review Claim",
      target: deepLink,
    },
    sourceType: "join_claim",
    sourceReference: String(claim._id),
    dedupeKey,
  });
  await enqueueHermesOperationalEvent(ctx, {
    eventType: "join_claim_pending",
    dedupeKey,
    displayName: safeName,
    deepLink,
  });
  return result;
}

function cooldownRemaining(claim: Claim, now = Date.now()) {
  if (statusOf(claim) !== "rejected") return 0;
  return Math.max(0, JOIN_CLAIM_RESUBMISSION_COOLDOWN_MS - (now - claim.lastClaimedAt));
}

async function getClaimForRecipient(
  ctx: QueryCtx | MutationCtx,
  recipientId: Id<"notificationCampaignRecipients">,
) {
  return await ctx.db
    .query("communityInviteJoinClaims")
    .withIndex("by_campaignRecipient", (q) => q.eq("campaignRecipientId", recipientId))
    .unique();
}

export const getMyJoinClaim = query({
  args: { notificationId: v.id("userNotifications") },
  handler: async (ctx, args) => {
    const current = await currentClaimContext(ctx, args.notificationId);
    if (!current) {
      return {
        status: "none" as const,
        canSubmit: false,
        canResubmit: false,
        cooldownRemainingMs: 0,
        reviewNote: null,
      };
    }
    const [claim, controlled] = await Promise.all([
      getClaimForRecipient(ctx, current.recipient._id),
      controlledClaimGate(ctx),
    ]);
    const active = controlled && campaignIsActive(current.campaign, current.profile);
    if (!claim) {
      return {
        status: "none" as const,
        canSubmit: active,
        canResubmit: false,
        cooldownRemainingMs: 0,
        reviewNote: null,
      };
    }
    const remaining = cooldownRemaining(claim);
    return {
      ...claimProjection(claim),
      memberStatus: current.profile.memberStatus ?? null,
      approvedAt: current.profile.approvedAt ?? null,
      canSubmit: false,
      canResubmit: statusOf(claim) === "rejected" && active && remaining === 0,
      cooldownRemainingMs: remaining,
    };
  },
});

export const submitMyJoinClaim = mutation({
  args: { notificationId: v.id("userNotifications") },
  handler: async (ctx, args) => {
    const current = await currentClaimContext(ctx, args.notificationId);
    if (!current) unavailableClaim();
    if (!(await controlledClaimGate(ctx))) unavailableClaim();
    if (!campaignIsActive(current.campaign, current.profile)) inactiveClaim();

    const existing = await getClaimForRecipient(ctx, current.recipient._id);
    if (existing) {
      if (statusOf(existing) === "pending" || statusOf(existing) === "confirmed") {
        if (current.profile.memberStatus !== "verified_member") {
          await enqueueWhatsAppReconciliation(ctx, current.profile._id, "join_claim_submitted");
        }
        return claimProjection(existing);
      }
      const now = Date.now();
      if (cooldownRemaining(existing, now) > 0) {
        throw new ConvexError("Tunggu beberapa menit sebelum mengirim ulang.");
      }
      if (!joinClaimCanTransition("rejected", "pending")) unavailableClaim();
      const next = {
        ...existing,
        status: "pending" as const,
        attemptCount: existing.attemptCount + 1,
        claimedAt: now,
        lastClaimedAt: now,
        reviewedAt: undefined,
        reviewedBy: undefined,
        reviewNote: undefined,
        rejectedAt: undefined,
        updatedAt: now,
      };
      await ctx.db.patch(existing._id, next);
      await enqueueWhatsAppReconciliation(ctx, current.profile._id, "join_claim_submitted", now);
      const updated = (await ctx.db.get(existing._id))!;
      await appendClaimAudit(ctx, updated, "resubmitted", "member", "Member");
      await notifyAdminNewJoinClaim(ctx, updated, current.profile);
      return claimProjection(updated);
    }

    const now = Date.now();
    const claimId = await ctx.db.insert("communityInviteJoinClaims", {
      campaignId: current.campaign._id,
      campaignRecipientId: current.recipient._id,
      recipientClerkUserId: current.profile.clerkUserId,
      profileId: current.profile._id,
      status: "pending",
      attemptCount: 1,
      claimedAt: now,
      lastClaimedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    const claim = (await ctx.db.get(claimId))!;
    await enqueueWhatsAppReconciliation(ctx, current.profile._id, "join_claim_submitted", now);
    await appendClaimAudit(ctx, claim, "submitted", "member", "Member");
    await notifyAdminNewJoinClaim(ctx, claim, current.profile);
    return claimProjection(claim);
  },
});

function adminClaimProjection(
  claim: Claim,
  campaign: Doc<"notificationCampaigns"> | null,
  recipient: Doc<"notificationCampaignRecipients"> | null,
  profile: Doc<"profiles"> | null,
  controlled: boolean,
) {
  const approvalHandoff =
    statusOf(claim) !== "confirmed"
      ? { status: "blocked" as const, reason: "Join claim belum dikonfirmasi." }
      : !profile
        ? { status: "blocked" as const, reason: "Profil canonical tidak tersedia." }
        : memberBlocksApproval(profile)
          ? { status: "blocked" as const, reason: "Status akun saat ini mencegah approval member." }
          : profile.memberStatus === "verified_member" && claim.memberApprovedAt
          ? {
              status: "approved" as const,
              reason: null,
              approvedAt: claim.memberApprovedAt,
              approvedBy: claim.memberApprovedBy ?? null,
              approvalSource: "community_invite_join_claim" as const,
              onboardingNotificationCreated: claim.onboardingNotificationCreated === true,
            }
          : profile.memberStatus === "verified_member"
            ? {
                status: "already_approved" as const,
                reason: null,
                approvedAt: profile.approvedAt ?? null,
                approvedBy: profile.approvedBy ?? null,
                approvalSource: "existing_approval" as const,
                onboardingNotificationCreated: false,
              }
            : !controlled ||
                profile.memberStatus !== "needs_review" ||
                !hasCompleteVerificationSubmission(profile)
              ? { status: "blocked" as const, reason: "Status akun atau controlled test gate mencegah approval." }
              : { status: "ready" as const, reason: null };
  return {
    claimId: claim._id,
    status: statusOf(claim),
    attemptCount: claim.attemptCount,
    claimedAt: claim.claimedAt,
    lastClaimedAt: claim.lastClaimedAt,
    reviewedAt: claim.reviewedAt ?? null,
    reviewNote: claim.reviewNote ?? null,
    confirmedAt: claim.confirmedAt ?? null,
    confirmedBy: claim.reviewedBy ?? null,
    rejectedAt: claim.rejectedAt ?? null,
    campaign: campaign
      ? { campaignId: campaign._id, title: campaign.title, status: campaign.status, expiresAt: campaign.expiresAt ?? null }
      : null,
    member: {
      displayName: profile?.displayName ?? profile?.whatsappName ?? "Member tanpa identitas",
      username: profile?.plpUsername ?? null,
      whatsappDisplayName: profile?.whatsappName ?? null,
      verificationStatus: profile?.memberStatus ?? null,
      inviteStatus: recipient?.processingState ?? null,
      invitedAt: recipient?.inboxCreatedAt ?? null,
      openedAt: recipient?.openedAt ?? null,
      ctaClickedAt: recipient?.ctaClickedAt ?? null,
      accessState:
        profile?.memberStatus === "verified_member" && !memberBlocksApproval(profile)
          ? "member"
          : "restricted",
    },
    approvalHandoff,
  };
}

async function expandAdminClaim(
  ctx: QueryCtx,
  claim: Claim,
  settings?: Doc<"communityInviteSettings"> | null,
) {
  const [campaign, recipient, profile] = await Promise.all([
    ctx.db.get(claim.campaignId),
    ctx.db.get(claim.campaignRecipientId),
    claim.profileId ? ctx.db.get(claim.profileId) : null,
  ]);
  const controlled = Boolean(
    profile &&
      settings?.mode === "controlled_test" &&
      (settings.controlledProfileIds ?? []).some((id) => id === profile._id),
  );
  return adminClaimProjection(claim, campaign, recipient, profile, controlled);
}

export const listJoinClaims = query({
  args: {
    adminToken: v.string(),
    status: v.optional(claimStatusValidator),
    campaignId: v.optional(v.id("notificationCampaigns")),
    paginationOpts: v.optional(paginationOptsValidator),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const requested = args.paginationOpts?.numItems ?? 25;
    const numItems = Math.max(1, Math.min(Math.floor(requested), ADMIN_PAGE_SIZE_MAX));
    const cursor = args.paginationOpts?.cursor ?? null;
    const result = args.campaignId
      ? await ctx.db
          .query("communityInviteJoinClaims")
          .withIndex("by_campaign_status_claimedAt", (q) => {
            const campaign = q.eq("campaignId", args.campaignId!);
            return args.status ? campaign.eq("status", args.status) : campaign;
          })
          .order("desc")
          .paginate({ numItems, cursor })
      : args.status
        ? await ctx.db
            .query("communityInviteJoinClaims")
            .withIndex("by_status_claimedAt", (q) => q.eq("status", args.status!))
            .order("desc")
            .paginate({ numItems, cursor })
        : await ctx.db
            .query("communityInviteJoinClaims")
            .withIndex("by_claimedAt")
            .order("desc")
            .paginate({ numItems, cursor });
    const settings = await ctx.db
      .query("communityInviteSettings")
      .withIndex("by_key", (q) => q.eq("key", "community_invite"))
      .unique();
    return {
      ...result,
      page: await Promise.all(result.page.map((claim) => expandAdminClaim(ctx, claim, settings))),
    };
  },
});

async function countStatus(ctx: QueryCtx, status: ClaimStatus) {
  const rows = await ctx.db
    .query("communityInviteJoinClaims")
    .withIndex("by_status_claimedAt", (q) => q.eq("status", status))
    .take(CLAIM_SUMMARY_LIMIT);
  return { count: rows.length, capped: rows.length === CLAIM_SUMMARY_LIMIT };
}

export const getJoinClaimSummary = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const [pending, confirmed, rejected] = await Promise.all([
      countStatus(ctx, "pending"),
      countStatus(ctx, "confirmed"),
      countStatus(ctx, "rejected"),
    ]);
    return { pending, confirmed, rejected };
  },
});

export const getNeedsReviewJoinClaimStatuses = query({
  args: { adminToken: v.string(), profileIds: v.array(v.id("profiles")) },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const profileIds = [...new Set(args.profileIds.map(String))].slice(0, NEEDS_REVIEW_STATUS_LIMIT) as Id<"profiles">[];
    const entries = await Promise.all(
      profileIds.map(async (profileId) => {
        const latest = await ctx.db
          .query("communityInviteJoinClaims")
          .withIndex("by_profile_updatedAt", (q) => q.eq("profileId", profileId))
          .order("desc")
          .take(1);
        return [String(profileId), latest[0] ? statusOf(latest[0]) : null] as const;
      }),
    );
    return Object.fromEntries(entries);
  },
});

export const getJoinClaimForAdmin = query({
  args: { adminToken: v.string(), claimId: v.id("communityInviteJoinClaims") },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const claim = await ctx.db.get(args.claimId);
    if (!claim) return null;
    const settings = await ctx.db
      .query("communityInviteSettings")
      .withIndex("by_key", (q) => q.eq("key", "community_invite"))
      .unique();
    const [detail, audit] = await Promise.all([
      expandAdminClaim(ctx, claim, settings),
      ctx.db
        .query("communityInviteJoinClaimAuditLogs")
        .withIndex("by_claim_createdAt", (q) => q.eq("claimId", claim._id))
        .order("desc")
        .take(50),
    ]);
    return {
      ...detail,
      audit: audit.map((row) => ({
        action: row.action,
        actorType: row.actorType,
        actorLabel: row.actorLabel ?? null,
        attemptCount: row.attemptCount,
        createdAt: row.createdAt,
      })),
    };
  },
});

async function reviewableClaimContext(ctx: MutationCtx, claimId: Id<"communityInviteJoinClaims">) {
  const claim = await ctx.db.get(claimId);
  if (!claim) throw new ConvexError("Klaim tidak tersedia.");
  const [recipient, profile] = await Promise.all([
    ctx.db.get(claim.campaignRecipientId),
    claim.profileId ? ctx.db.get(claim.profileId) : null,
  ]);
  if (
    !recipient ||
    !profile ||
    recipient.campaignId !== claim.campaignId ||
    recipient.profileId !== profile._id ||
    recipient.recipientClerkUserId !== claim.recipientClerkUserId ||
    profile.clerkUserId !== claim.recipientClerkUserId
  ) {
    throw new ConvexError("Klaim tidak tersedia.");
  }
  return { claim, recipient, profile };
}

function assertReviewEligible(profile: Doc<"profiles">) {
  if (evaluateCommunityInviteRecipient(profile).status !== "eligible") {
    throw new ConvexError("Member tidak lagi memenuhi syarat untuk dikonfirmasi.");
  }
}

async function notifyDecision(
  ctx: MutationCtx,
  claim: Claim,
  decision: "confirmed" | "rejected",
  profile: Doc<"profiles">,
) {
  if (!canReceiveVerificationNotification(profile)) return null;
  const confirmed = decision === "confirmed";
  return await createNotification(ctx, {
    recipientClerkUserId: claim.recipientClerkUserId,
    type: "verification",
    title: confirmed ? "Keanggotaan Grup Dikonfirmasi" : "Klaim Bergabung Belum Dikonfirmasi",
    body: confirmed
      ? "Admin telah mengonfirmasi bahwa kamu sudah bergabung ke grup Pak Login Pak. Proses status member akan dilanjutkan pada tahap berikutnya."
      : "Admin belum dapat mengonfirmasi keanggotaanmu di grup Pak Login Pak. Buka Inbox untuk melihat status klaimmu.",
    priority: "high",
    actionType: "open_inbox",
    sourceType: "join_claim",
    sourceReference: String(claim._id),
    dedupeKey: `join-claim:${claim._id}:attempt:${claim.attemptCount}:${decision}`,
  });
}

export const confirmJoinClaim = mutation({
  args: { adminToken: v.string(), claimId: v.id("communityInviteJoinClaims") },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    const { claim, profile } = await reviewableClaimContext(ctx, args.claimId);
    if (statusOf(claim) === "confirmed") {
      if (profile.alreadyJoinedCommunityGroup !== "yes") {
        await ctx.db.patch(profile._id, { alreadyJoinedCommunityGroup: "yes", updatedAt: Date.now() });
      }
      if (profile.memberStatus !== "verified_member") {
        await enqueueWhatsAppReconciliation(ctx, profile._id, "join_claim_confirmed");
      }
      return claimProjection(claim);
    }
    if (statusOf(claim) !== "pending" || !joinClaimCanTransition("pending", "confirmed")) {
      throw new ConvexError("Klaim sudah ditinjau.");
    }
    assertReviewEligible(profile);
    const now = Date.now();
    await ctx.db.patch(claim._id, {
      status: "confirmed",
      confirmedAt: now,
      reviewedAt: now,
      reviewedBy: admin.label ?? "Admin PLP",
      updatedAt: now,
    });
    await ctx.db.patch(profile._id, { alreadyJoinedCommunityGroup: "yes", updatedAt: now });
    await enqueueWhatsAppReconciliation(ctx, profile._id, "join_claim_confirmed", now);
    const updated = (await ctx.db.get(claim._id))!;
    await appendClaimAudit(ctx, updated, "confirmed", "admin", admin.label);
    await resolveAdminOperationalNotifications(ctx, {
      sourceType: "join_claim",
      sourceReference: String(claim._id),
    });
    await notifyDecision(ctx, updated, "confirmed", profile);
    return claimProjection(updated);
  },
});

export const rejectJoinClaim = mutation({
  args: {
    adminToken: v.string(),
    claimId: v.id("communityInviteJoinClaims"),
    reviewNote: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    const reviewNote = safeReviewNote(args.reviewNote);
    const { claim, profile } = await reviewableClaimContext(ctx, args.claimId);
    if (statusOf(claim) === "rejected" && claim.reviewNote === reviewNote) return claimProjection(claim);
    if (statusOf(claim) !== "pending" || !joinClaimCanTransition("pending", "rejected")) {
      throw new ConvexError("Klaim sudah ditinjau.");
    }
    const now = Date.now();
    await ctx.db.patch(claim._id, {
      status: "rejected",
      reviewNote,
      rejectedAt: now,
      reviewedAt: now,
      reviewedBy: admin.label ?? "Admin PLP",
      updatedAt: now,
    });
    const updated = (await ctx.db.get(claim._id))!;
    await appendClaimAudit(ctx, updated, "rejected", "admin", admin.label, reviewNote);
    await resolveAdminOperationalNotifications(ctx, {
      sourceType: "join_claim",
      sourceReference: String(claim._id),
    });
    await notifyDecision(ctx, updated, "rejected", profile);
    return claimProjection(updated);
  },
});

async function approvalAuditForClaim(ctx: QueryCtx | MutationCtx, claimId: Id<"communityInviteJoinClaims">) {
  return await ctx.db
    .query("profileVerificationAuditLogs")
    .withIndex("by_approvalSource", (q) =>
      q
        .eq("approvalSourceType", "community_invite_join_claim")
        .eq("approvalSourceId", String(claimId)),
    )
    .first();
}

export const approveMemberFromJoinClaim = mutation({
  args: { adminToken: v.string(), claimId: v.id("communityInviteJoinClaims") },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    const { claim, recipient, profile } = await reviewableClaimContext(ctx, args.claimId);
    if (statusOf(claim) !== "confirmed") {
      throw new ConvexError("Join claim harus dikonfirmasi sebelum approval member.");
    }
    if (memberBlocksApproval(profile)) {
      throw new ConvexError("Status akun saat ini mencegah approval member.");
    }

    const existingAudit = await approvalAuditForClaim(ctx, claim._id);
    if (profile.memberStatus === "verified_member") {
      return {
        status: existingAudit ? ("approved" as const) : ("already_approved" as const),
        approvedAt: profile.approvedAt ?? existingAudit?.createdAt ?? null,
        onboardingNotificationCreated: false,
      };
    }
    if (existingAudit) {
      throw new ConvexError("Status akun saat ini mencegah approval member.");
    }
    if (!(await controlledApprovalGate(ctx, profile._id))) {
      throw new ConvexError("Approval claim diblokir oleh controlled test gate.");
    }
    const idempotencyKey = `member-approval:${claim._id}`;
    const approval = await applyMemberVerificationAction(
      ctx,
      { profileId: profile._id },
      "verified_member",
      admin,
      {
        sourceType: "community_invite_join_claim",
        sourceId: String(claim._id),
        campaignRecipientId: recipient._id,
        idempotencyKey,
      },
    );
    const notification = await createNotification(ctx, {
      recipientClerkUserId: profile.clerkUserId,
      type: "verification",
      title: "Selamat, Akunmu Sudah Disetujui",
      body: "Statusmu sebagai member Pak Login Pak sudah disetujui. Kamu sekarang dapat menggunakan fitur member sesuai akses akunmu.",
      priority: "high",
      actionType: "open_profile",
      sourceType: "member_approval",
      sourceReference: String(claim._id),
      dedupeKey: `member-approval:${profile._id}:${claim._id}`,
    });
    await ctx.db.patch(approval.auditId, {
      onboardingNotificationId: notification.notificationId,
      onboardingNotificationCreated: notification.created,
    });
    await ctx.db.patch(claim._id, {
      memberApprovedAt: approval.transitionedAt,
      memberApprovedBy: admin.label ?? "Admin PLP",
      onboardingNotificationCreated: notification.created,
      updatedAt: approval.transitionedAt,
    });
    return {
      status: "approved" as const,
      approvedAt: approval.transitionedAt,
      onboardingNotificationCreated: notification.created,
    };
  },
});
