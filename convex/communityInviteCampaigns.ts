import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requireAdmin } from "./admin_auth";
import { requireCurrentClerkUserId } from "./authz";
import { findMemberVerificationSearchMatch } from "./lib/profileVerificationSearch";
import { isPrivilegedClerkUser } from "./lib/profileMemberWorkflow";
import {
  campaignCanTransition,
  DEFAULT_COMMUNITY_INVITE_MAX_RECIPIENTS,
  evaluateCommunityInviteRecipient,
  isValidCommunityInviteUrl,
  MAX_COMMUNITY_INVITE_RECIPIENTS,
  maskCommunityInviteUrl,
  nextCommunityInviteBatch,
  normalizeCommunityInviteSettings,
  resolveCampaignAvailability,
  resolveCommunityInviteGate,
  resolveRecipientSnapshot,
  setFirstTimestamp,
  type CommunityInviteCampaignState,
  type CommunityInviteSkipReason,
} from "./communityInvites";
import {
  canReceiveVerificationNotification,
  createNotification,
  notificationIsExpired,
  resolveCanonicalNotificationOwner,
} from "./notifications";
import { normalizePlpPhone } from "./hermesOnboarding";

declare const process: { env: Record<string, string | undefined> };

const BATCH_SIZE = 50;
const HARD_RECIPIENT_LIMIT = MAX_COMMUNITY_INVITE_RECIPIENTS;
const CONTROLLED_RECIPIENT_LIMIT = 10;
const PROFILE_SCAN_LIMIT = HARD_RECIPIENT_LIMIT + 1;
const STATUS_LOOKUP_LIMIT = 2_000;
const ACTIVE_CAMPAIGN_STATUSES = new Set<CommunityInviteCampaignState>([
  "queued",
  "sending",
  "completed",
]);
const WEB_INVITATION_BATCH_LIMIT = 10;
const WEB_INVITATION_JOB_PREFIX = "web-community-invite:";
const WEB_INVITATION_EXPIRY_MS = 48 * 60 * 60 * 1000;

export function resolveWebInvitationBatchLimit(value = process.env.PLP_ONBOARDING_BATCH_LIMIT) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0
    ? Math.min(parsed, WEB_INVITATION_BATCH_LIMIT)
    : WEB_INVITATION_BATCH_LIMIT;
}

function jakartaDateKey(now = Date.now()) {
  return new Date(now + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function effectiveRecipientLimit(recipientPolicy: "controlled_allowlist" | "admin_selected", configuredLimit: number) {
  return recipientPolicy === "admin_selected" ? HARD_RECIPIENT_LIMIT : configuredLimit;
}

type Campaign = Doc<"notificationCampaigns">;
type Recipient = Doc<"notificationCampaignRecipients">;
type Profile = Doc<"profiles">;
type InviteSelectionStatus =
  | "all"
  | "Belum Diundang"
  | "Inbox Terkirim"
  | "Undangan Dibuka"
  | "Link Dibuka"
  | "Undangan Kedaluwarsa"
  | "Gagal Diproses";
type ClaimSelectionStatus = "all" | "none" | "pending" | "confirmed" | "rejected";
type InviteSelectionFilter = {
  search?: string;
  inviteStatus?: InviteSelectionStatus;
  claimStatus?: ClaimSelectionStatus;
};

const selectionFilterValidator = v.object({
  search: v.optional(v.string()),
  inviteStatus: v.optional(v.union(
    v.literal("all"),
    v.literal("Belum Diundang"),
    v.literal("Inbox Terkirim"),
    v.literal("Undangan Dibuka"),
    v.literal("Link Dibuka"),
    v.literal("Undangan Kedaluwarsa"),
    v.literal("Gagal Diproses"),
  )),
  claimStatus: v.optional(v.union(
    v.literal("all"),
    v.literal("none"),
    v.literal("pending"),
    v.literal("confirmed"),
    v.literal("rejected"),
  )),
});

function plainText(value: string, label: string, max: number) {
  const clean = value.trim();
  if (
    !clean ||
    clean.length > max ||
    /<\/?[a-z][^>]*>/i.test(clean) ||
    /\b(?:https?:\/\/|www\.|chat\.whatsapp\.com\b)/i.test(clean)
  ) {
    throw new ConvexError(`${label} tidak valid.`);
  }
  return clean;
}

function operationKey(value: string, label: string, max = 120) {
  const clean = value.trim();
  if (
    clean.length > max ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{7,119}$/.test(clean)
  ) {
    throw new ConvexError(`${label} tidak valid.`);
  }
  return clean;
}

function normalizeSelectionFilter(filter?: InviteSelectionFilter): InviteSelectionFilter {
  const search = filter?.search?.trim();
  if (search && search.length > 200) throw new ConvexError("Filter pencarian terlalu panjang.");
  return {
    search: search || undefined,
    inviteStatus: filter?.inviteStatus ?? "all",
    claimStatus: filter?.claimStatus ?? "all",
  };
}

function deriveLatestInviteStatus(input: {
  inboxCreatedAt?: number;
  pushStatus?: Recipient["pushStatus"];
  openedAt?: number;
  ctaClickedAt?: number;
  skippedAt?: number;
  expiresAt?: number;
}) {
  if (input.ctaClickedAt) return "Link Dibuka" as const;
  if (input.openedAt) return "Undangan Dibuka" as const;
  if (input.expiresAt !== undefined && input.expiresAt <= Date.now()) {
    return "Undangan Kedaluwarsa" as const;
  }
  if (input.skippedAt) return "Gagal Diproses" as const;
  if (input.inboxCreatedAt) return "Inbox Terkirim" as const;
  return "Belum Diundang" as const;
}

async function latestInviteStatus(ctx: QueryCtx | MutationCtx, profileId: Id<"profiles">) {
  const recipient = (
    await ctx.db
      .query("notificationCampaignRecipients")
      .withIndex("by_profile_createdAt", (q) => q.eq("profileId", profileId))
      .order("desc")
      .take(1)
  )[0];
  if (!recipient) return "Belum Diundang" as const;
  const notification = recipient.notificationId ? await ctx.db.get(recipient.notificationId) : null;
  return deriveLatestInviteStatus({
    inboxCreatedAt: recipient.inboxCreatedAt,
    pushStatus: notification?.pushDeliveryStatus ?? recipient.pushStatus,
    openedAt: recipient.openedAt,
    ctaClickedAt: recipient.ctaClickedAt,
    skippedAt: recipient.skippedAt,
    expiresAt: notification?.expiresAt,
  });
}

async function latestClaimStatus(ctx: QueryCtx | MutationCtx, profileId: Id<"profiles">) {
  const claim = (
    await ctx.db
      .query("communityInviteJoinClaims")
      .withIndex("by_profile_updatedAt", (q) => q.eq("profileId", profileId))
      .order("desc")
      .take(1)
  )[0];
  return claim?.status ?? ("none" as const);
}

async function loadNeedsReviewSelection(
  ctx: QueryCtx | MutationCtx,
  input?: InviteSelectionFilter,
) {
  const filter = normalizeSelectionFilter(input);
  // ponytail: resolve the complete server set here; the browser only receives bounded IDs.
  // If this collection reaches Convex function limits, add a denormalized selection index rather than a page cap.
  const scanned = await ctx.db
    .query("profiles")
    .withIndex("by_memberStatus", (q) => q.eq("memberStatus", "needs_review"))
    .collect();
  const search = filter.search;
  const signedUsers = search ? await ctx.db.query("signedUsers").collect() : [];
  const usernames = new Map(
    signedUsers.flatMap((row) => (row.username ? [[row.clerkUserId, row.username] as const] : [])),
  );
  // ponytail: bounded per-profile status lookups; add denormalized selection indexes if this ceiling matters.
  const matches = await Promise.all(
    scanned.map(async (profile) => {
      if (
        search &&
        !findMemberVerificationSearchMatch(
          profile as Parameters<typeof findMemberVerificationSearchMatch>[0],
          search,
          {
            currentUsername: usernames.get(profile.clerkUserId),
            legacyUsername: profile.plpUsername,
          },
        )
      ) {
        return null;
      }
      if (
        filter.inviteStatus !== "all" &&
        (await latestInviteStatus(ctx, profile._id)) !== filter.inviteStatus
      ) {
        return null;
      }
      if (
        filter.claimStatus !== "all" &&
        (await latestClaimStatus(ctx, profile._id)) !== filter.claimStatus
      ) {
        return null;
      }
      return profile;
    }),
  );
  const selected = matches.filter((profile): profile is Profile => profile !== null);
  const safe = await Promise.all(
    selected.map(async (profile) =>
      (await isPrivilegedClerkUser(ctx, profile.clerkUserId)) ? null : profile,
    ),
  );
  return safe.filter((profile): profile is Profile => profile !== null);
}

function validateDraft(input: {
  title: string;
  notificationTitle: string;
  body: string;
  inviteUrl: string;
  expiresAt?: number;
  recipientMode: "selected" | "all_eligible";
  selectedProfileIds?: Id<"profiles">[];
  selectionFilter?: InviteSelectionFilter;
  includePreviouslyInvited?: boolean;
}) {
  const expiresAt = input.expiresAt;
  if (expiresAt !== undefined && (!Number.isFinite(expiresAt) || expiresAt <= Date.now())) {
    throw new ConvexError("Tanggal kedaluwarsa harus di masa depan.");
  }
  if (!isValidCommunityInviteUrl(input.inviteUrl)) {
    throw new ConvexError("Link undangan harus berupa https://chat.whatsapp.com/<kode>.");
  }
  const selected = [...new Set((input.selectedProfileIds ?? []).map(String))];
  if (input.recipientMode === "selected" && selected.length === 0) {
    throw new ConvexError("Pilih minimal satu calon member.");
  }
  if (input.recipientMode === "selected" && selected.length > HARD_RECIPIENT_LIMIT) {
    throw new ConvexError("Pilihan penerima melebihi batas campaign.");
  }
  return {
    title: plainText(input.title, "Judul campaign", 100),
    notificationTitle: plainText(input.notificationTitle, "Judul Inbox", 100),
    body: plainText(input.body, "Pesan Inbox", 2_000),
    inviteUrl: input.inviteUrl.trim(),
    expiresAt,
    selectedProfileIds:
      input.recipientMode === "selected"
        ? (selected as Id<"profiles">[])
        : undefined,
    selectionFilter:
      input.recipientMode === "all_eligible"
        ? normalizeSelectionFilter(input.selectionFilter)
        : undefined,
  };
}

function isExpired(campaign: Campaign, now = Date.now()) {
  return campaign.expiresAt !== undefined && campaign.expiresAt <= now;
}

async function appendAudit(
  ctx: MutationCtx,
  campaignId: Id<"notificationCampaigns">,
  action: Doc<"communityInviteAuditLogs">["action"],
  actorLabel?: string,
  recipientCount?: number,
) {
  await ctx.db.insert("communityInviteAuditLogs", {
    campaignId,
    action,
    actorLabel,
    recipientCount,
    createdAt: Date.now(),
  });
}

async function getSettings(ctx: QueryCtx | MutationCtx) {
  const settings = await ctx.db
    .query("communityInviteSettings")
    .withIndex("by_key", (q) => q.eq("key", "community_invite"))
    .unique();
  return normalizeCommunityInviteSettings(settings);
}

async function loadCandidateProfiles(ctx: QueryCtx | MutationCtx, campaign: Campaign) {
  if (campaign.recipientMode === "selected") {
    const selected = campaign.selectedProfileIds ?? [];
    const profiles = (await Promise.all(selected.map((profileId) => ctx.db.get(profileId)))).filter(
      (profile): profile is Profile => profile !== null,
    );
    const safe = await Promise.all(
      profiles.map(async (profile) =>
        (await isPrivilegedClerkUser(ctx, profile.clerkUserId)) ? null : profile,
      ),
    );
    return safe.filter((profile): profile is Profile => profile !== null);
  }
  return await loadNeedsReviewSelection(ctx, campaign.selectionFilter);
}

async function hasActiveInviteForProfile(ctx: QueryCtx | MutationCtx, profileId: Id<"profiles">) {
  const recipients = await ctx.db
    .query("notificationCampaignRecipients")
    .withIndex("by_profile_createdAt", (q) => q.eq("profileId", profileId))
    .order("desc")
    .take(25);
  const campaigns = await Promise.all(recipients.map((recipient) => ctx.db.get(recipient.campaignId)));
  return campaigns.some(
    (campaign) =>
      campaign &&
      ACTIVE_CAMPAIGN_STATUSES.has(campaign.status) &&
      !isExpired(campaign) &&
      campaign.type === "community_invite",
  );
}

type Snapshot = Awaited<ReturnType<typeof buildSnapshot>>;

async function buildSnapshot(ctx: QueryCtx | MutationCtx, campaign: Campaign) {
  const profiles = await loadCandidateProfiles(ctx, campaign);
  if (campaign.recipientMode === "all_eligible" && profiles.length > HARD_RECIPIENT_LIMIT) {
    throw new ConvexError(`Jumlah Needs Review melebihi batas campaign ${HARD_RECIPIENT_LIMIT}.`);
  }
  const requestedProfileIds =
    campaign.recipientMode === "selected"
      ? (campaign.selectedProfileIds ?? []).map(String)
      : profiles.map((profile) => String(profile._id));
  const alreadyInvitedProfileIds = campaign.includePreviouslyInvited
    ? []
    : (
        await Promise.all(
          profiles.map(async (profile) =>
            (await hasActiveInviteForProfile(ctx, profile._id)) ? String(profile._id) : null,
          ),
        )
      ).filter((id): id is string => id !== null);
  const resolved = resolveRecipientSnapshot({
    requestedProfileIds,
    profiles: profiles.map((profile) => ({ ...profile, _id: String(profile._id) })),
    alreadyInvitedProfileIds,
  });
  const profilesById = new Map(profiles.map((profile) => [String(profile._id), profile]));
  const ownerKeysByProfileId = new Map<string, string>();
  const ambiguousProfileIds = new Set(
    (
      await Promise.all(
        resolved.eligible.map(async (profileId) => {
          const profile = profilesById.get(profileId);
          if (!profile) return profileId;
          const owner = await resolveCanonicalNotificationOwner(ctx, profile);
          if (!owner) return profileId;
          ownerKeysByProfileId.set(profileId, owner.ownerKey);
          return null;
        }),
      )
    ).filter((profileId): profileId is string => profileId !== null),
  );
  if (ambiguousProfileIds.size > 0) {
    resolved.eligible = resolved.eligible.filter((profileId) => !ambiguousProfileIds.has(profileId));
    resolved.skipped.push(
      ...Array.from(ambiguousProfileIds, (profileId) => ({ profileId, reason: "missing_identity" as const })),
    );
  }
  return {
    ...resolved,
    profilesById,
    ownerKeysByProfileId,
    requestedCount: requestedProfileIds.length,
  };
}

async function buildPreview(ctx: QueryCtx | MutationCtx, campaign: Campaign) {
  const snapshot = await buildSnapshot(ctx, campaign);
  const eligibleProfiles = snapshot.eligible.flatMap((profileId) => {
    const profile = snapshot.profilesById.get(profileId);
    return profile ? [profile] : [];
  });
  const subscriptionCounts = await Promise.all(
    eligibleProfiles.map(async (profile) => {
      const ownerKey = snapshot.ownerKeysByProfileId.get(String(profile._id));
      if (!ownerKey) return 0;
      const subscriptions = await ctx.db
        .query("pushSubscriptions")
        .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", ownerKey))
        .take(50);
      return subscriptions.some((subscription) => subscription.isActive !== false) ? 1 : 0;
    }),
  );
  const settings = await getSettings(ctx);
  const maximumRecipients = effectiveRecipientLimit(settings.recipientPolicy, settings.maxRecipients);
  const gate = resolveCommunityInviteGate({
    mode: settings.mode,
    recipientPolicy: settings.recipientPolicy,
    allowedProfileIds: settings.controlledProfileIds,
    selectedProfileIds: snapshot.eligible,
    recipientCount: snapshot.eligible.length,
    maximumRecipients,
  });
  const skippedByReason = snapshot.skipped.reduce<Record<string, number>>((counts, skipped) => {
    counts[skipped.reason] = (counts[skipped.reason] ?? 0) + 1;
    return counts;
  }, {});
  const activePushRecipients = subscriptionCounts.reduce<number>((sum, count) => sum + count, 0);
  return {
    selectedRows: snapshot.requestedCount,
    eligibleRecipients: snapshot.eligible.length,
    skippedRecipients: snapshot.skipped.length,
    skippedByReason,
    activePushRecipients,
    withoutPushRecipients: snapshot.eligible.length - activePushRecipients,
    gate,
    gateMode: settings.mode,
    recipientPolicy: settings.recipientPolicy,
    maximumRecipients,
    productionEnabled: settings.productionEnabled,
    expiresAt: campaign.expiresAt ?? null,
    maskedInviteUrl: maskCommunityInviteUrl(campaign.inviteUrl),
    inboxPreview: { title: campaign.notificationTitle, body: campaign.body },
    pushPreview: "Pendaftaranmu sudah diterima. Buka Inbox untuk melihat undangan grup Pak Login Pak.",
  };
}

function campaignProjection(campaign: Campaign) {
  return {
    campaignId: campaign._id,
    title: campaign.title,
    notificationTitle: campaign.notificationTitle,
    body: campaign.body,
    status: isExpired(campaign) && campaign.status !== "cancelled" ? "expired" : campaign.status,
    recipientMode: campaign.recipientMode,
    includePreviouslyInvited: campaign.includePreviouslyInvited === true,
    expiresAt: campaign.expiresAt ?? null,
    createdBy: campaign.createdBy,
    createdAt: campaign.createdAt,
    updatedAt: campaign.updatedAt,
    queuedAt: campaign.queuedAt ?? null,
    startedAt: campaign.startedAt ?? null,
    completedAt: campaign.completedAt ?? null,
    cancelledAt: campaign.cancelledAt ?? null,
    snapshotRecipientCount: campaign.snapshotRecipientCount ?? 0,
    processedCount: campaign.processedCount ?? 0,
    inboxCreatedCount: campaign.inboxCreatedCount ?? 0,
    inboxIdempotentCount: campaign.inboxIdempotentCount ?? 0,
    skippedCount: campaign.skippedCount ?? 0,
    lastErrorCategory: campaign.lastErrorCategory ?? null,
    maskedInviteUrl: maskCommunityInviteUrl(campaign.inviteUrl),
  };
}

async function campaignDeliverySummary(ctx: QueryCtx, campaign: Campaign) {
  const recipients = await ctx.db
    .query("notificationCampaignRecipients")
    .withIndex("by_campaign", (q) => q.eq("campaignId", campaign._id))
    .take(PROFILE_SCAN_LIMIT);
  const notifications = await Promise.all(
    recipients.map((recipient) =>
      recipient.notificationId ? ctx.db.get(recipient.notificationId) : Promise.resolve(null),
    ),
  );
  const pushStatus = notifications.map(
    (notification, index) => notification?.pushDeliveryStatus ?? recipients[index].pushStatus,
  );
  const eligible = recipients.filter(
    (recipient) =>
      recipient.eligibilitySnapshot === "eligible" && recipient.processingState !== "skipped",
  ).length;
  const skipped = recipients.filter((recipient) => recipient.skippedAt !== undefined).length;
  const selected = campaign.selectedProfileIds?.length ?? recipients.length;
  const alreadyInvited = recipients.filter((recipient) => recipient.skipReason === "already_invited").length;
  const alreadyJoined = recipients.filter((recipient) => recipient.skipReason === "already_joined").length;
  const invalid = recipients.filter(
    (recipient) =>
      recipient.skippedAt !== undefined &&
      recipient.skipReason !== "already_invited" &&
      recipient.skipReason !== "already_joined",
  ).length;
  const inboxCreated = recipients.filter(
    (recipient) => recipient.inboxCreatedAt !== undefined && recipient.inboxIdempotent !== true,
  ).length;
  const inboxIdempotent = recipients.filter(
    (recipient) => recipient.inboxIdempotent === true,
  ).length;
  return {
    recipients: recipients.length,
    selected,
    eligible,
    inboxCreated,
    inboxIdempotent,
    inboxDelivered: inboxCreated + inboxIdempotent,
    skipped,
    alreadyInvited,
    alreadyJoined,
    invalid,
    pushTargets: pushStatus.filter((status) => status !== undefined && status !== "no_subscription").length,
    pushSent: pushStatus.filter((status) => status === "sent").length,
    noSubscription: pushStatus.filter((status) => status === "no_subscription").length,
    pushFailed: pushStatus.filter((status) => status === "failed" || status === "partial_failure")
      .length,
    opened: recipients.filter((recipient) => recipient.openedAt !== undefined).length,
    clicked: recipients.filter((recipient) => recipient.ctaClickedAt !== undefined).length,
    countsReconciled:
      selected === eligible + skipped &&
      recipients.length === selected &&
      eligible === inboxCreated + inboxIdempotent,
    capped: recipients.length >= PROFILE_SCAN_LIMIT,
  };
}

export const setCommunityInviteSettings = mutation({
  args: {
    adminToken: v.string(),
    mode: v.union(
      v.literal("disabled"),
      v.literal("controlled_test"),
      v.literal("production_enabled"),
    ),
    recipientPolicy: v.optional(v.union(v.literal("controlled_allowlist"), v.literal("admin_selected"))),
    controlledProfileIds: v.optional(v.array(v.id("profiles"))),
    maxRecipients: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    if (args.mode === "production_enabled") {
      throw new ConvexError("Mode production tidak tersedia.");
    }
    const controlledProfileIds = [...new Set((args.controlledProfileIds ?? []).map(String))];
    const recipientPolicy = args.recipientPolicy ?? "admin_selected";
    const maxRecipients = args.maxRecipients ?? DEFAULT_COMMUNITY_INVITE_MAX_RECIPIENTS;
    if (
      !Number.isSafeInteger(maxRecipients) ||
      maxRecipients < 1 ||
      maxRecipients > HARD_RECIPIENT_LIMIT
    ) {
      throw new ConvexError("Batas penerima tidak valid.");
    }
    if (
      args.mode === "controlled_test" &&
      recipientPolicy === "controlled_allowlist" &&
      controlledProfileIds.length > CONTROLLED_RECIPIENT_LIMIT
    ) {
      throw new ConvexError("Allowlist controlled test terlalu besar.");
    }
    const controlledProfiles = await Promise.all(
      controlledProfileIds.map((profileId) => ctx.db.get(profileId as Id<"profiles">)),
    );
    if (controlledProfiles.some((profile) => profile === null)) {
      throw new ConvexError("Allowlist controlled test memuat profil yang tidak tersedia.");
    }
    const now = Date.now();
    const current = await ctx.db
      .query("communityInviteSettings")
      .withIndex("by_key", (q) => q.eq("key", "community_invite"))
      .unique();
    const patch = {
      key: "community_invite" as const,
      mode: args.mode,
      recipientPolicy,
      controlledProfileIds: controlledProfileIds as Id<"profiles">[],
      maxRecipients,
      updatedBy: admin.label ?? "Admin PLP",
      updatedAt: now,
    };
    if (current) await ctx.db.patch(current._id, patch);
    else await ctx.db.insert("communityInviteSettings", patch);
    return { mode: args.mode, recipientPolicy, controlledRecipientCount: controlledProfileIds.length, maxRecipients };
  },
});

export const getCommunityInviteSettings = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const settings = await getSettings(ctx);
    return {
      mode: settings.mode,
      recipientPolicy: settings.recipientPolicy,
      controlledRecipientCount: settings.controlledProfileIds.length,
      maxRecipients: settings.maxRecipients,
      productionEnabled: settings.productionEnabled,
    };
  },
});

export const previewNeedsReviewSelection = query({
  args: {
    adminToken: v.string(),
    selectionFilter: v.optional(selectionFilterValidator),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const [profiles, settings] = await Promise.all([
      loadNeedsReviewSelection(ctx, args.selectionFilter),
      getSettings(ctx),
    ]);
    const maximumRecipients = effectiveRecipientLimit(settings.recipientPolicy, settings.maxRecipients);
    return {
      selectedCount: profiles.length,
      profileIds: profiles.slice(0, maximumRecipients).map((profile) => profile._id),
      maximumRecipients,
      overLimit: profiles.length > maximumRecipients,
      capped: profiles.length >= PROFILE_SCAN_LIMIT,
    };
  },
});

type ReviewNotificationSkipReason =
  | "missing_profile"
  | "missing_identity"
  | "not_needs_review"
  | "unavailable"
  | "ambiguous_identity";

async function buildReviewNotificationPreview(
  ctx: QueryCtx | MutationCtx,
  profileIds: Id<"profiles">[],
) {
  const selectedProfileIds = [...new Set(profileIds.map(String))];
  if (selectedProfileIds.length > HARD_RECIPIENT_LIMIT) {
    throw new ConvexError("Pilihan penerima notifikasi melebihi batas teknis 500.");
  }
  const resolved = await Promise.all(
    selectedProfileIds.map(async (profileId) => {
      const profile = await ctx.db.get(profileId as Id<"profiles">);
      let reason: ReviewNotificationSkipReason | null = null;
      if (!profile) reason = "missing_profile";
      else if (profile.memberStatus !== "needs_review") reason = "not_needs_review";
      else if (!canReceiveVerificationNotification(profile)) reason = "unavailable";
      else {
        const owner = await resolveCanonicalNotificationOwner(ctx, profile);
        if (!profile.clerkUserId.trim()) reason = "missing_identity";
        else if (!owner) reason = "ambiguous_identity";
      }
      if (reason || !profile) {
        return {
          profile: null,
          profileId,
          reason: reason ?? "missing_profile",
          push: false,
        };
      }
      const subscriptions = await ctx.db
        .query("pushSubscriptions")
        .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", profile.clerkUserId.trim()))
        .take(50);
      return {
        profile,
        profileId,
        reason: null,
        push: subscriptions.some((subscription) => subscription.isActive !== false),
      };
    }),
  );
  const eligible = resolved.flatMap((result) => (result.profile ? [result.profile] : []));
  const skipped = resolved.filter(
    (result): result is typeof result & { reason: ReviewNotificationSkipReason } =>
      result.reason !== null,
  );
  const skippedByReason = skipped.reduce<Record<string, number>>((counts, result) => {
    counts[result.reason] = (counts[result.reason] ?? 0) + 1;
    return counts;
  }, {});
  const activePushRecipients = resolved.filter((result) => result.profile && result.push).length;
  return {
    selectedCount: selectedProfileIds.length,
    eligibleCount: eligible.length,
    skippedCount: skipped.length,
    skippedByReason,
    activePushRecipients,
    withoutPushRecipients: eligible.length - activePushRecipients,
    allowed: eligible.length > 0,
    blockedReason: eligible.length > 0 ? null : "Tidak ada penerima yang masih memenuhi syarat.",
    eligible,
  };
}

export const previewReviewNotification = query({
  args: { adminToken: v.string(), profileIds: v.array(v.id("profiles")) },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const { eligible: _eligible, ...preview } = await buildReviewNotificationPreview(
      ctx,
      args.profileIds,
    );
    return preview;
  },
});

export const sendReviewNotification = mutation({
  args: {
    adminToken: v.string(),
    profileIds: v.array(v.id("profiles")),
    title: v.string(),
    message: v.string(),
    actionType: v.union(v.literal("open_inbox"), v.literal("open_profile")),
    operationId: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const title = plainText(args.title, "Judul notifikasi", 100);
    const message = plainText(args.message, "Pesan notifikasi", 2_000);
    const operationId = operationKey(args.operationId, "Operation ID notification review", 80);
    const preview = await buildReviewNotificationPreview(ctx, args.profileIds);
    if (!preview.allowed) {
      throw new ConvexError("Tidak ada penerima yang masih memenuhi syarat.");
    }
    let inboxCreated = 0;
    let duplicateCount = 0;
    for (const profile of preview.eligible) {
      const created = await createNotification(ctx, {
        recipientClerkUserId: profile.clerkUserId.trim(),
        type: "verification",
        title,
        body: message,
        priority: "normal",
        actionType: args.actionType,
        sourceType: "member_review",
        sourceReference: operationId,
        dedupeKey: `member-review:${operationId}:${profile._id}`,
      });
      if (created.created) inboxCreated += 1;
      else duplicateCount += 1;
    }
    return {
      selectedCount: preview.selectedCount,
      eligibleCount: preview.eligibleCount,
      skippedCount: preview.skippedCount,
      activePushRecipients: preview.activePushRecipients,
      withoutPushRecipients: preview.withoutPushRecipients,
      inboxCreated,
      duplicateCount,
    };
  },
});

export const createCampaignDraft = mutation({
  args: {
    adminToken: v.string(),
    title: v.string(),
    notificationTitle: v.string(),
    body: v.string(),
    inviteUrl: v.string(),
    expiresAt: v.optional(v.number()),
    recipientMode: v.union(v.literal("selected"), v.literal("all_eligible")),
    selectedProfileIds: v.optional(v.array(v.id("profiles"))),
    selectionFilter: v.optional(selectionFilterValidator),
    includePreviouslyInvited: v.optional(v.boolean()),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    const key = operationKey(args.idempotencyKey, "Idempotency key campaign");
    const existing = await ctx.db
      .query("notificationCampaigns")
      .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", key))
      .unique();
    if (existing) return { campaignId: existing._id, created: false as const };
    const draft = validateDraft(args);
    const now = Date.now();
    const campaignId = await ctx.db.insert("notificationCampaigns", {
      type: "community_invite",
      title: draft.title,
      notificationTitle: draft.notificationTitle,
      body: draft.body,
      status: "draft",
      recipientMode: args.recipientMode,
      selectedProfileIds: draft.selectedProfileIds,
      selectionFilter: draft.selectionFilter,
      includePreviouslyInvited: args.includePreviouslyInvited === true,
      inviteUrl: draft.inviteUrl,
      expiresAt: draft.expiresAt,
      createdBy: admin.label ?? "Admin PLP",
      createdAt: now,
      updatedAt: now,
      idempotencyKey: key,
      batchSize: BATCH_SIZE,
    });
    await appendAudit(ctx, campaignId, "created", admin.label);
    if (draft.expiresAt !== undefined) {
      await ctx.scheduler.runAt(draft.expiresAt, internal.communityInviteCampaigns.expireCampaign, {
        campaignId,
      });
    }
    return { campaignId, created: true as const };
  },
});

export const updateCampaignDraft = mutation({
  args: {
    adminToken: v.string(),
    campaignId: v.id("notificationCampaigns"),
    title: v.string(),
    notificationTitle: v.string(),
    body: v.string(),
    inviteUrl: v.string(),
    expiresAt: v.optional(v.number()),
    recipientMode: v.union(v.literal("selected"), v.literal("all_eligible")),
    selectedProfileIds: v.optional(v.array(v.id("profiles"))),
    selectionFilter: v.optional(selectionFilterValidator),
    includePreviouslyInvited: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const campaign = await ctx.db.get(args.campaignId);
    if (!campaign || campaign.status !== "draft") throw new ConvexError("Draft campaign tidak tersedia.");
    const draft = validateDraft(args);
    await ctx.db.patch(args.campaignId, {
      ...draft,
      recipientMode: args.recipientMode,
      selectionFilter: draft.selectionFilter,
      includePreviouslyInvited: args.includePreviouslyInvited === true,
      updatedAt: Date.now(),
    });
    if (draft.expiresAt !== undefined) {
      await ctx.scheduler.runAt(draft.expiresAt, internal.communityInviteCampaigns.expireCampaign, {
        campaignId: args.campaignId,
      });
    }
    return { campaignId: args.campaignId };
  },
});

export const previewCampaign = query({
  args: { adminToken: v.string(), campaignId: v.id("notificationCampaigns") },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const campaign = await ctx.db.get(args.campaignId);
    if (!campaign || campaign.type !== "community_invite") throw new ConvexError("Campaign tidak tersedia.");
    if (campaign.status !== "draft" && campaign.status !== "ready") {
      throw new ConvexError("Preview hanya tersedia sebelum campaign dikirim.");
    }
    return await buildPreview(ctx, campaign);
  },
});

export const prepareCampaign = mutation({
  args: { adminToken: v.string(), campaignId: v.id("notificationCampaigns") },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    const campaign = await ctx.db.get(args.campaignId);
    if (!campaign || campaign.type !== "community_invite") throw new ConvexError("Campaign tidak tersedia.");
    if (campaign.status !== "draft" && campaign.status !== "ready") {
      throw new ConvexError("Campaign tidak dapat disiapkan.");
    }
    if (isExpired(campaign)) throw new ConvexError("Campaign sudah kedaluwarsa.");
    const preview = await buildPreview(ctx, campaign);
    if (campaign.status === "draft") {
      await ctx.db.patch(campaign._id, { status: "ready", updatedAt: Date.now() });
      await appendAudit(ctx, campaign._id, "ready", admin.label, preview.eligibleRecipients);
    }
    return preview;
  },
});

async function queueCampaignCore(
  ctx: MutationCtx,
  campaign: Campaign,
  actorLabel: string,
  options: { batchSize?: number; allowBlocked?: boolean } = {},
) {
    const snapshot = await buildSnapshot(ctx, campaign);
    const settings = await getSettings(ctx);
    const gate = resolveCommunityInviteGate({
      mode: settings.mode,
      recipientPolicy: settings.recipientPolicy,
      allowedProfileIds: settings.controlledProfileIds,
      selectedProfileIds: snapshot.eligible,
      recipientCount: snapshot.eligible.length,
      maximumRecipients: effectiveRecipientLimit(settings.recipientPolicy, settings.maxRecipients),
    });
    if (!gate.allowed) {
      if (options.allowBlocked) {
        return { campaignId: campaign._id, queued: false as const, blockedReason: gate.reason };
      }
      throw new ConvexError("Pengiriman campaign masih diblokir oleh production safety gate.");
    }
    const now = Date.now();
    for (const profileId of snapshot.eligible) {
      const profile = snapshot.profilesById.get(profileId);
      const ownerKey = snapshot.ownerKeysByProfileId.get(profileId);
      if (!profile || !ownerKey) continue;
      await ctx.db.insert("notificationCampaignRecipients", {
        campaignId: campaign._id,
        profileId: profile._id,
        recipientClerkUserId: ownerKey,
        eligibilitySnapshot: "eligible",
        processingState: "pending",
        createdAt: now,
      });
    }
    for (const skipped of snapshot.skipped) {
      const profile = snapshot.profilesById.get(skipped.profileId);
      await ctx.db.insert("notificationCampaignRecipients", {
        campaignId: campaign._id,
        profileId: profile?._id,
        recipientClerkUserId: profile?.clerkUserId,
        eligibilitySnapshot:
          skipped.reason === "missing_identity"
            ? "missing_identity"
            : skipped.reason === "already_invited"
              ? "already_invited"
              : skipped.reason === "already_joined"
                ? "already_joined"
              : "ineligible",
        processingState: "skipped",
        createdAt: now,
        skippedAt: now,
        skipReason: skipped.reason,
      });
    }
    await ctx.db.patch(campaign._id, {
      status: "queued",
      queuedAt: now,
      updatedAt: now,
      snapshotRecipientCount: snapshot.eligible.length + snapshot.skipped.length,
      processedCount: snapshot.skipped.length,
      inboxCreatedCount: 0,
      inboxIdempotentCount: 0,
      skippedCount: snapshot.skipped.length,
      batchSize: Math.min(
        BATCH_SIZE,
        Math.max(1, Math.floor(options.batchSize ?? campaign.batchSize ?? BATCH_SIZE)),
      ),
      scheduledBatchToken: 1,
    });
    await appendAudit(ctx, campaign._id, "queued", actorLabel, snapshot.eligible.length);
    await ctx.scheduler.runAfter(0, internal.communityInviteCampaigns.processCampaignBatch, {
      campaignId: campaign._id,
      batchToken: 1,
    });
    return { campaignId: campaign._id, queued: true as const };
}

export const queueCampaign = mutation({
  args: { adminToken: v.string(), campaignId: v.id("notificationCampaigns") },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    const campaign = await ctx.db.get(args.campaignId);
    if (!campaign || campaign.type !== "community_invite") throw new ConvexError("Campaign tidak tersedia.");
    if (campaign.status === "queued" || campaign.status === "sending" || campaign.status === "completed") {
      return { campaignId: campaign._id, queued: false as const };
    }
    if (campaign.status !== "ready") throw new ConvexError("Campaign belum siap dikirim.");
    if (isExpired(campaign)) throw new ConvexError("Campaign sudah kedaluwarsa.");
    return queueCampaignCore(ctx, campaign, admin.label ?? "Admin PLP");
  },
});

async function recordWebAutomationRun(
  ctx: MutationCtx,
  input: { now: number; result: string; campaignId?: Id<"notificationCampaigns"> },
) {
  const settings = await ctx.db
    .query("communityInviteSettings")
    .withIndex("by_key", (q) => q.eq("key", "community_invite"))
    .unique();
  const patch = {
    lastWebAutomationRunAt: input.now,
    lastWebAutomationCampaignId: input.campaignId,
    lastWebAutomationResult: input.result.slice(0, 120),
  };
  if (settings) await ctx.db.patch(settings._id, patch);
  else {
    await ctx.db.insert("communityInviteSettings", {
      key: "community_invite",
      mode: "controlled_test",
      recipientPolicy: "admin_selected",
      controlledProfileIds: [],
      maxRecipients: DEFAULT_COMMUNITY_INVITE_MAX_RECIPIENTS,
      updatedBy: "PakLoginPakIntern 12:00 WIB",
      updatedAt: input.now,
      ...patch,
    });
  }
}

async function latestWebInviteTemplate(ctx: MutationCtx) {
  const campaigns = await ctx.db
    .query("notificationCampaigns")
    .withIndex("by_createdAt")
    .order("desc")
    .take(50);
  return campaigns.find(
    (campaign) =>
      campaign.type === "community_invite" &&
      campaign.status !== "cancelled" &&
      campaign.status !== "expired" &&
      isValidCommunityInviteUrl(campaign.inviteUrl),
  );
}

async function webInvitationCandidates(ctx: MutationCtx, limit: number) {
  const profiles = await ctx.db
    .query("profiles")
    .withIndex("by_memberStatus", (q) => q.eq("memberStatus", "needs_review"))
    .collect();
  // ponytail: bounded duplicate scan; add a canonical phone index if profiles exceed 500.
  const allProfiles = await ctx.db.query("profiles").take(PROFILE_SCAN_LIMIT);
  const phoneCounts = new Map<string, number>();
  for (const profile of allProfiles) {
    const phone = normalizePlpPhone(profile.whatsappName);
    if (phone) phoneCounts.set(phone, (phoneCounts.get(phone) ?? 0) + 1);
  }
  const candidates: Profile[] = [];
  for (const profile of profiles) {
    if (await isPrivilegedClerkUser(ctx, profile.clerkUserId)) continue;
    const phone = normalizePlpPhone(profile.whatsappName);
    if (phone && (phoneCounts.get(phone) ?? 0) > 1) continue;
    if (evaluateCommunityInviteRecipient(profile).status !== "eligible") continue;
    if (await hasActiveInviteForProfile(ctx, profile._id)) continue;
    candidates.push(profile);
    if (candidates.length >= limit) break;
  }
  return candidates;
}

export const runNoonInvitationJob = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const batchLimit = resolveWebInvitationBatchLimit();
    const idempotencyKey = `${WEB_INVITATION_JOB_PREFIX}${jakartaDateKey(now)}`;
    const existing = await ctx.db
      .query("notificationCampaigns")
      .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", idempotencyKey))
      .unique();
    if (existing) {
      return {
        created: false as const,
        campaignId: existing._id,
        status: existing.status,
        batchLimit,
      };
    }

    const template = await latestWebInviteTemplate(ctx);
    if (!template) {
      await recordWebAutomationRun(ctx, { now, result: "missing_invite_template" });
      return { created: false as const, result: "missing_invite_template", batchLimit };
    }
    const candidates = await webInvitationCandidates(ctx, batchLimit);
    if (candidates.length === 0) {
      await recordWebAutomationRun(ctx, { now, result: "no_eligible_candidates" });
      return { created: false as const, result: "no_eligible_candidates", batchLimit };
    }

    const campaignId = await ctx.db.insert("notificationCampaigns", {
      type: "community_invite",
      title: template.title,
      notificationTitle: template.notificationTitle,
      body: template.body,
      status: "ready",
      recipientMode: "selected",
      selectedProfileIds: candidates.map((profile) => profile._id),
      includePreviouslyInvited: false,
      inviteUrl: template.inviteUrl,
      expiresAt: Math.max(template.expiresAt ?? 0, now + WEB_INVITATION_EXPIRY_MS),
      createdBy: "PakLoginPakIntern 12:00 WIB",
      createdAt: now,
      updatedAt: now,
      idempotencyKey,
      batchSize: batchLimit,
    });
    await appendAudit(ctx, campaignId, "created", "PakLoginPakIntern 12:00 WIB", candidates.length);
    const campaign = (await ctx.db.get(campaignId))!;
    await appendAudit(ctx, campaignId, "ready", "PakLoginPakIntern 12:00 WIB", candidates.length);
    const queued = await queueCampaignCore(ctx, campaign, "PakLoginPakIntern 12:00 WIB", {
      batchSize: batchLimit,
      allowBlocked: true,
    });
    const result = queued.queued ? "queued" : `blocked:${queued.blockedReason}`;
    await recordWebAutomationRun(ctx, { now, result, campaignId });
    return { created: true as const, ...queued, candidateCount: candidates.length, batchLimit, result };
  },
});

export const processCampaignBatch = internalMutation({
  args: { campaignId: v.id("notificationCampaigns"), batchToken: v.number() },
  handler: async (ctx, args) => {
    const campaign = await ctx.db.get(args.campaignId);
    if (!campaign || campaign.type !== "community_invite" || campaign.scheduledBatchToken !== args.batchToken) {
      return { processed: 0, status: "ignored" as const };
    }
    if (campaign.status === "cancelled" || campaign.status === "expired" || isExpired(campaign)) {
      if (campaign.status !== "cancelled" && campaign.status !== "expired") {
        await ctx.db.patch(campaign._id, { status: "expired", updatedAt: Date.now() });
        await appendAudit(ctx, campaign._id, "expired");
      }
      return { processed: 0, status: "stopped" as const };
    }
    if (campaign.status !== "queued" && campaign.status !== "sending") {
      return { processed: 0, status: "ignored" as const };
    }
    const pending = await ctx.db
      .query("notificationCampaignRecipients")
      .withIndex("by_campaign_processing", (q) =>
        q.eq("campaignId", campaign._id).eq("processingState", "pending"),
      )
      .take(Math.min(BATCH_SIZE, Math.max(1, Math.floor(campaign.batchSize ?? BATCH_SIZE))));
    if (pending.length === 0) {
      await ctx.db.patch(campaign._id, {
        status: "completed",
        completedAt: Date.now(),
        updatedAt: Date.now(),
        scheduledBatchToken: undefined,
      });
      await appendAudit(ctx, campaign._id, "completed", undefined, campaign.snapshotRecipientCount);
      return { processed: 0, status: "completed" as const };
    }
    let processed = campaign.processedCount ?? 0;
    let inboxCreated = campaign.inboxCreatedCount ?? 0;
    let inboxIdempotent = campaign.inboxIdempotentCount ?? 0;
    let skipped = campaign.skippedCount ?? 0;
    if (campaign.status === "queued") {
      await ctx.db.patch(campaign._id, { status: "sending", startedAt: Date.now(), updatedAt: Date.now() });
      await appendAudit(ctx, campaign._id, "sending");
    }
    try {
      for (const recipient of nextCommunityInviteBatch(
        pending,
        Math.min(BATCH_SIZE, Math.max(1, Math.floor(campaign.batchSize ?? BATCH_SIZE))),
      )) {
        const profile = recipient.profileId ? await ctx.db.get(recipient.profileId) : null;
        const owner = profile
          ? await resolveCanonicalNotificationOwner(ctx, profile)
          : null;
        const decision = evaluateCommunityInviteRecipient(profile);
        if (
          !profile ||
          !owner ||
          !recipient.recipientClerkUserId ||
          owner.ownerKey !== recipient.recipientClerkUserId ||
          decision.status !== "eligible"
        ) {
          const skipReason: CommunityInviteSkipReason =
            decision.status === "skipped_missing_identity"
              ? "missing_identity"
              : decision.status === "skipped_ineligible"
                ? decision.reason
                : "missing_identity";
          await ctx.db.patch(recipient._id, {
            processingState: "skipped",
            skippedAt: Date.now(),
            skipReason,
          });
          processed += 1;
          skipped += 1;
          continue;
        }
        const notification = await createNotification(ctx, {
          recipientClerkUserId: owner.ownerKey,
          type: "community_invite",
          title: campaign.notificationTitle,
          body: campaign.body,
          priority: "high",
          actionType: "community_invite",
          sourceType: "community_invite",
          sourceReference: String(campaign._id),
          dedupeKey: `community-invite:${campaign._id}:${recipient.recipientClerkUserId}`,
          expiresAt: campaign.expiresAt,
        });
        await ctx.db.patch(recipient._id, {
          processingState: "inbox_created",
          notificationId: notification.notificationId,
          inboxCreatedAt: Date.now(),
          inboxIdempotent: !notification.created,
          pushStatus: "queued",
        });
        processed += 1;
        if (notification.created) inboxCreated += 1;
        else inboxIdempotent += 1;
      }
    } catch {
      await ctx.db.patch(campaign._id, {
        status: "partial_failed",
        updatedAt: Date.now(),
        lastErrorCategory: "inbox_write",
        scheduledBatchToken: undefined,
        processedCount: processed,
        inboxCreatedCount: inboxCreated,
        inboxIdempotentCount: inboxIdempotent,
        skippedCount: skipped,
      });
      await appendAudit(ctx, campaign._id, "partial_failed");
      return { processed, status: "partial_failed" as const };
    }
    const remaining = await ctx.db
      .query("notificationCampaignRecipients")
      .withIndex("by_campaign_processing", (q) =>
        q.eq("campaignId", campaign._id).eq("processingState", "pending"),
      )
      .take(1);
    if (remaining.length === 0) {
      await ctx.db.patch(campaign._id, {
        status: "completed",
        completedAt: Date.now(),
        updatedAt: Date.now(),
        scheduledBatchToken: undefined,
        processedCount: processed,
        inboxCreatedCount: inboxCreated,
        inboxIdempotentCount: inboxIdempotent,
        skippedCount: skipped,
      });
      await appendAudit(ctx, campaign._id, "completed", undefined, campaign.snapshotRecipientCount);
      return { processed, status: "completed" as const };
    }
    const nextBatchToken = args.batchToken + 1;
    await ctx.db.patch(campaign._id, {
      updatedAt: Date.now(),
      scheduledBatchToken: nextBatchToken,
      processedCount: processed,
      inboxCreatedCount: inboxCreated,
      inboxIdempotentCount: inboxIdempotent,
      skippedCount: skipped,
    });
    await ctx.scheduler.runAfter(0, internal.communityInviteCampaigns.processCampaignBatch, {
      campaignId: campaign._id,
      batchToken: nextBatchToken,
    });
    return { processed, status: "sending" as const };
  },
});

export const resumeCampaign = mutation({
  args: { adminToken: v.string(), campaignId: v.id("notificationCampaigns") },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    const campaign = await ctx.db.get(args.campaignId);
    if (!campaign || campaign.status !== "partial_failed" || !campaignCanTransition("partial_failed", "queued")) {
      throw new ConvexError("Campaign tidak dapat dilanjutkan.");
    }
    if (isExpired(campaign)) throw new ConvexError("Campaign sudah kedaluwarsa.");
    const nextBatchToken = (campaign.scheduledBatchToken ?? 0) + 1;
    await ctx.db.patch(campaign._id, {
      status: "queued",
      updatedAt: Date.now(),
      lastErrorCategory: undefined,
      scheduledBatchToken: nextBatchToken,
    });
    await appendAudit(ctx, campaign._id, "queued", admin.label);
    await ctx.scheduler.runAfter(0, internal.communityInviteCampaigns.processCampaignBatch, {
      campaignId: campaign._id,
      batchToken: nextBatchToken,
    });
    return { campaignId: campaign._id };
  },
});

export const cancelCampaign = mutation({
  args: { adminToken: v.string(), campaignId: v.id("notificationCampaigns") },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    const campaign = await ctx.db.get(args.campaignId);
    if (!campaign || !["draft", "ready", "queued", "sending"].includes(campaign.status)) {
      throw new ConvexError("Campaign tidak dapat dibatalkan.");
    }
    await ctx.db.patch(campaign._id, {
      status: "cancelled",
      cancelledAt: Date.now(),
      updatedAt: Date.now(),
      scheduledBatchToken: undefined,
    });
    await appendAudit(ctx, campaign._id, "cancelled", admin.label);
    return { campaignId: campaign._id };
  },
});

export const expireCampaign = internalMutation({
  args: { campaignId: v.id("notificationCampaigns") },
  handler: async (ctx, args) => {
    const campaign = await ctx.db.get(args.campaignId);
    if (!campaign || !isExpired(campaign) || campaign.status === "cancelled" || campaign.status === "expired") {
      return null;
    }
    await ctx.db.patch(campaign._id, {
      status: "expired",
      updatedAt: Date.now(),
      scheduledBatchToken: undefined,
    });
    await appendAudit(ctx, campaign._id, "expired");
    return null;
  },
});

export const listCampaigns = query({
  args: { adminToken: v.string(), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const limit = Math.max(1, Math.min(Math.floor(args.limit ?? 25), 50));
    const rows = await ctx.db
      .query("notificationCampaigns")
      .withIndex("by_createdAt")
      .order("desc")
      .take(limit);
    return rows.map(campaignProjection);
  },
});

export const getCampaignDetail = query({
  args: {
    adminToken: v.string(),
    campaignId: v.id("notificationCampaigns"),
    paginationOpts: v.optional(paginationOptsValidator),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const campaign = await ctx.db.get(args.campaignId);
    if (!campaign || campaign.type !== "community_invite") return null;
    const requested = args.paginationOpts?.numItems ?? 25;
    const numItems = Math.max(1, Math.min(Math.floor(requested), HARD_RECIPIENT_LIMIT));
    const recipients = await ctx.db
      .query("notificationCampaignRecipients")
      .withIndex("by_campaign", (q) => q.eq("campaignId", campaign._id))
      .order("desc")
      .paginate({ numItems, cursor: args.paginationOpts?.cursor ?? null });
    const page = await Promise.all(
      recipients.page.map(async (recipient) => {
        const [profile, notification] = await Promise.all([
          recipient.profileId ? ctx.db.get(recipient.profileId) : null,
          recipient.notificationId ? ctx.db.get(recipient.notificationId) : null,
        ]);
        return {
          recipientId: recipient._id,
          displayName: profile?.displayName ?? profile?.whatsappName ?? "Member tanpa identitas",
          processingState: recipient.processingState,
          inboxCreatedAt: recipient.inboxCreatedAt ?? null,
          pushStatus: notification?.pushDeliveryStatus ?? recipient.pushStatus ?? null,
          openedAt: recipient.openedAt ?? null,
          ctaClickedAt: recipient.ctaClickedAt ?? null,
          skippedAt: recipient.skippedAt ?? null,
          skipReason: recipient.skipReason ?? null,
        };
      }),
    );
    const audit = await ctx.db
      .query("communityInviteAuditLogs")
      .withIndex("by_campaign_createdAt", (q) => q.eq("campaignId", campaign._id))
      .order("desc")
      .take(50);
    const summary = await campaignDeliverySummary(ctx, campaign);
    return { campaign: campaignProjection(campaign), summary, recipients: { ...recipients, page }, audit };
  },
});

export const getNeedsReviewInviteStatuses = query({
  args: { adminToken: v.string(), profileIds: v.array(v.id("profiles")) },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const profileIds = [...new Set(args.profileIds.map(String))].slice(0, STATUS_LOOKUP_LIMIT) as Id<"profiles">[];
    const entries = await Promise.all(
      profileIds.map(async (profileId) => {
        const recipient = await ctx.db
          .query("notificationCampaignRecipients")
          .withIndex("by_profile_createdAt", (q) => q.eq("profileId", profileId))
          .order("desc")
          .take(1);
        const latest = recipient[0];
        if (!latest) return [String(profileId), null] as const;
        const [campaign, notification] = await Promise.all([
          ctx.db.get(latest.campaignId),
          latest.notificationId ? ctx.db.get(latest.notificationId) : null,
        ]);
        if (!campaign) return [String(profileId), null] as const;
        return [
          String(profileId),
          {
            inboxCreatedAt: latest.inboxCreatedAt ?? null,
            pushStatus: notification?.pushDeliveryStatus ?? latest.pushStatus ?? null,
            openedAt: latest.openedAt ?? null,
            ctaClickedAt: latest.ctaClickedAt ?? null,
            skippedAt: latest.skippedAt ?? null,
            expiresAt: campaign.expiresAt ?? null,
          },
        ] as const;
      }),
    );
    return Object.fromEntries(entries);
  },
});

async function currentInviteContext(ctx: QueryCtx | MutationCtx, notificationId: Id<"userNotifications">) {
  const clerkUserId = await requireCurrentClerkUserId(ctx);
  const owner = await resolveCanonicalNotificationOwner(ctx, clerkUserId);
  const profile = owner?.profile;
  const notification = await ctx.db.get(notificationId);
  if (
    !owner ||
    !profile ||
    !notification ||
    notification.recipientClerkUserId !== owner.ownerKey ||
    notification.type !== "community_invite" ||
    notification.actionType !== "community_invite" ||
    notificationIsExpired(notification)
  ) {
    return null;
  }
  const recipient = await ctx.db
    .query("notificationCampaignRecipients")
    .withIndex("by_notificationId", (q) => q.eq("notificationId", notificationId))
    .unique();
  if (
    !recipient ||
    recipient.recipientClerkUserId !== owner.ownerKey ||
    recipient.profileId !== profile._id
  ) {
    return null;
  }
  const campaign = await ctx.db.get(recipient.campaignId);
  if (!campaign || campaign.type !== "community_invite") return null;
  return { profile, notification, recipient, campaign };
}

export const getInviteState = query({
  args: { notificationId: v.id("userNotifications") },
  handler: async (ctx, args) => {
    const current = await currentInviteContext(ctx, args.notificationId);
    if (!current) return { state: "unavailable" as const };
    return {
      state: resolveCampaignAvailability({
        campaignStatus: current.campaign.status,
        expiresAt: current.campaign.expiresAt,
        now: Date.now(),
        isOwner: true,
        recipientEligible: evaluateCommunityInviteRecipient(current.profile).status === "eligible",
      }),
    };
  },
});

export const recordInviteOpened = mutation({
  args: { notificationId: v.id("userNotifications") },
  handler: async (ctx, args) => {
    const current = await currentInviteContext(ctx, args.notificationId);
    if (!current) return null;
    const openedAt = setFirstTimestamp(current.recipient.openedAt, Date.now());
    if (current.recipient.openedAt === undefined) {
      await ctx.db.patch(current.recipient._id, { openedAt });
    }
    return { openedAt };
  },
});

export const resolveInvite = mutation({
  args: { notificationId: v.id("userNotifications") },
  handler: async (ctx, args) => {
    const current = await currentInviteContext(ctx, args.notificationId);
    const availability = current
      ? resolveCampaignAvailability({
          campaignStatus: current.campaign.status,
          expiresAt: current.campaign.expiresAt,
          now: Date.now(),
          isOwner: true,
          recipientEligible: evaluateCommunityInviteRecipient(current.profile).status === "eligible",
        })
      : "unavailable";
    if (!current || availability !== "active" || !isValidCommunityInviteUrl(current.campaign.inviteUrl)) {
      throw new ConvexError("Undangan tidak tersedia.");
    }
    const ctaClickedAt = setFirstTimestamp(current.recipient.ctaClickedAt, Date.now());
    if (current.recipient.ctaClickedAt === undefined) {
      await ctx.db.patch(current.recipient._id, { ctaClickedAt });
    }
    return { inviteUrl: current.campaign.inviteUrl, ctaClickedAt };
  },
});
