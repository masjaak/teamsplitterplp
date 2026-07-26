import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requireAdmin } from "./admin_auth";
import { requireCurrentClerkUserId } from "./authz";
import {
  campaignCanTransition,
  normalizeCommunityInviteMaxRecipients,
  evaluateCommunityInviteRecipient,
  isValidCommunityInviteUrl,
  maskCommunityInviteUrl,
  nextCommunityInviteBatch,
  resolveCampaignAvailability,
  resolveCommunityInviteGate,
  resolveRecipientSnapshot,
  setFirstTimestamp,
  type CommunityInviteCampaignState,
  type CommunityInviteGateMode,
  type CommunityInviteRecipientPolicy,
  type CommunityInviteSkipReason,
} from "./communityInvites";
import { createNotification, notificationIsExpired } from "./notifications";

const BATCH_SIZE = 50;
const HARD_RECIPIENT_LIMIT = 200;
const CONTROLLED_RECIPIENT_LIMIT = 10;
const PROFILE_SCAN_LIMIT = HARD_RECIPIENT_LIMIT + 1;
const ACTIVE_CAMPAIGN_STATUSES = new Set<CommunityInviteCampaignState>([
  "queued",
  "sending",
  "completed",
]);

type Campaign = Doc<"notificationCampaigns">;
type Recipient = Doc<"notificationCampaignRecipients">;
type Profile = Doc<"profiles">;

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

function idempotencyKey(value: string) {
  const clean = value.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{7,119}$/.test(clean)) {
    throw new ConvexError("Idempotency key campaign tidak valid.");
  }
  return clean;
}

function validateDraft(input: {
  title: string;
  notificationTitle: string;
  body: string;
  inviteUrl: string;
  expiresAt?: number;
  recipientMode: "selected" | "all_eligible";
  selectedProfileIds?: Id<"profiles">[];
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
  return {
    mode: (settings?.mode ?? "controlled_test") as CommunityInviteGateMode,
    recipientPolicy: (settings?.recipientPolicy ?? "admin_selected") as CommunityInviteRecipientPolicy,
    controlledProfileIds: (settings?.controlledProfileIds ?? []).map(String),
    maxRecipients: normalizeCommunityInviteMaxRecipients(settings?.maxRecipients),
  };
}

async function loadCandidateProfiles(ctx: QueryCtx | MutationCtx, campaign: Campaign) {
  if (campaign.recipientMode === "selected") {
    const selected = campaign.selectedProfileIds ?? [];
    return (await Promise.all(selected.map((profileId) => ctx.db.get(profileId)))).filter(
      (profile): profile is Profile => profile !== null,
    );
  }
  return await ctx.db
    .query("profiles")
    .withIndex("by_memberStatus", (q) => q.eq("memberStatus", "needs_review"))
    .take(PROFILE_SCAN_LIMIT);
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
  if (campaign.recipientMode === "all_eligible" && profiles.length >= PROFILE_SCAN_LIMIT) {
    throw new ConvexError("Jumlah Needs Review melebihi batas campaign. Pecah campaign terlebih dahulu.");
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
  const ambiguousProfileIds = new Set(
    (
      await Promise.all(
        resolved.eligible.map(async (profileId) => {
          const profile = profilesById.get(profileId);
          if (!profile) return profileId;
          const linked = await ctx.db
            .query("profiles")
            .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", profile.clerkUserId))
            .take(2);
          return linked.length === 1 && linked[0]._id === profile._id ? null : profileId;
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
  return { ...resolved, profilesById, requestedCount: requestedProfileIds.length };
}

async function buildPreview(ctx: QueryCtx | MutationCtx, campaign: Campaign) {
  const snapshot = await buildSnapshot(ctx, campaign);
  const eligibleProfiles = snapshot.eligible.flatMap((profileId) => {
    const profile = snapshot.profilesById.get(profileId);
    return profile ? [profile] : [];
  });
  const subscriptionCounts = await Promise.all(
    eligibleProfiles.map(async (profile) => {
      const subscriptions = await ctx.db
        .query("pushSubscriptions")
        .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", profile.clerkUserId))
        .take(50);
      return subscriptions.some((subscription) => subscription.isActive !== false) ? 1 : 0;
    }),
  );
  const settings = await getSettings(ctx);
  const gate = resolveCommunityInviteGate({
    mode: settings.mode,
    recipientPolicy: settings.recipientPolicy,
    allowedProfileIds: settings.controlledProfileIds,
    selectedProfileIds:
      campaign.recipientMode === "selected" ? (campaign.selectedProfileIds ?? []).map(String) : [],
    recipientCount: snapshot.requestedCount,
    maximumRecipients: settings.maxRecipients,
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
    maximumRecipients: settings.maxRecipients,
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
  return {
    recipients: recipients.length,
    inboxCreated: recipients.filter((recipient) => recipient.inboxCreatedAt !== undefined).length,
    skipped: recipients.filter((recipient) => recipient.skippedAt !== undefined).length,
    pushSent: pushStatus.filter((status) => status === "sent").length,
    noSubscription: pushStatus.filter((status) => status === "no_subscription").length,
    pushFailed: pushStatus.filter((status) => status === "failed" || status === "partial_failure")
      .length,
    opened: recipients.filter((recipient) => recipient.openedAt !== undefined).length,
    clicked: recipients.filter((recipient) => recipient.ctaClickedAt !== undefined).length,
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
    const maxRecipients = Math.floor(args.maxRecipients ?? 50);
    if (!Number.isFinite(maxRecipients) || maxRecipients < 1 || maxRecipients > HARD_RECIPIENT_LIMIT) {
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
    };
  },
});

export const sendReviewNotification = mutation({
  args: { adminToken: v.string(), profileId: v.id("profiles") },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const profile = await ctx.db.get(args.profileId);
    if (!profile || profile.memberStatus !== "needs_review") {
      throw new ConvexError("Penerima notifikasi review tidak tersedia.");
    }
    return await createNotification(ctx, {
      recipientClerkUserId: profile.clerkUserId,
      type: "verification",
      title: "Pendaftaran Masih Dalam Review",
      body: "Pendaftaranmu masih dalam proses review. Cek Profile dan Inbox untuk informasi berikutnya.",
      priority: "normal",
      actionType: "open_inbox",
      sourceType: "member_review",
      sourceReference: String(profile._id),
      dedupeKey: `member-review:${profile._id}`,
    });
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
    includePreviouslyInvited: v.optional(v.boolean()),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    const key = idempotencyKey(args.idempotencyKey);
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
    const snapshot = await buildSnapshot(ctx, campaign);
    const settings = await getSettings(ctx);
    const gate = resolveCommunityInviteGate({
      mode: settings.mode,
      recipientPolicy: settings.recipientPolicy,
      allowedProfileIds: settings.controlledProfileIds,
      selectedProfileIds:
        campaign.recipientMode === "selected" ? (campaign.selectedProfileIds ?? []).map(String) : [],
      recipientCount: snapshot.requestedCount,
      maximumRecipients: settings.maxRecipients,
    });
    if (!gate.allowed) {
      throw new ConvexError("Pengiriman campaign masih diblokir oleh production safety gate.");
    }
    const now = Date.now();
    for (const profileId of snapshot.eligible) {
      const profile = snapshot.profilesById.get(profileId);
      if (!profile) continue;
      await ctx.db.insert("notificationCampaignRecipients", {
        campaignId: campaign._id,
        profileId: profile._id,
        recipientClerkUserId: profile.clerkUserId,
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
      skippedCount: snapshot.skipped.length,
      scheduledBatchToken: 1,
    });
    await appendAudit(ctx, campaign._id, "queued", admin.label, snapshot.eligible.length);
    await ctx.scheduler.runAfter(0, internal.communityInviteCampaigns.processCampaignBatch, {
      campaignId: campaign._id,
      batchToken: 1,
    });
    return { campaignId: campaign._id, queued: true as const };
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
      .take(BATCH_SIZE);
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
    let skipped = campaign.skippedCount ?? 0;
    if (campaign.status === "queued") {
      await ctx.db.patch(campaign._id, { status: "sending", startedAt: Date.now(), updatedAt: Date.now() });
      await appendAudit(ctx, campaign._id, "sending");
    }
    try {
      for (const recipient of nextCommunityInviteBatch(pending, BATCH_SIZE)) {
        const profile = recipient.profileId ? await ctx.db.get(recipient.profileId) : null;
        const decision = evaluateCommunityInviteRecipient(profile);
        if (
          !profile ||
          !recipient.recipientClerkUserId ||
          profile.clerkUserId !== recipient.recipientClerkUserId ||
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
          recipientClerkUserId: recipient.recipientClerkUserId,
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
          pushStatus: "queued",
        });
        processed += 1;
        inboxCreated += 1;
      }
    } catch {
      await ctx.db.patch(campaign._id, {
        status: "partial_failed",
        updatedAt: Date.now(),
        lastErrorCategory: "inbox_write",
        scheduledBatchToken: undefined,
        processedCount: processed,
        inboxCreatedCount: inboxCreated,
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
    const numItems = Math.max(1, Math.min(Math.floor(requested), 50));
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
    const profileIds = [...new Set(args.profileIds.map(String))].slice(0, 50) as Id<"profiles">[];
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
  const profile = await ctx.db
    .query("profiles")
    .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
    .unique();
  const notification = await ctx.db.get(notificationId);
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
  const recipient = await ctx.db
    .query("notificationCampaignRecipients")
    .withIndex("by_notificationId", (q) => q.eq("notificationId", notificationId))
    .unique();
  if (
    !recipient ||
    recipient.recipientClerkUserId !== clerkUserId ||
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
