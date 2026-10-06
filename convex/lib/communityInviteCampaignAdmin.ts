import { ConvexError } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { DEFAULT_COMMUNITY_INVITE_MAX_RECIPIENTS } from "../communityInvites";
import { BATCH_SIZE, HARD_RECIPIENT_LIMIT, CONTROLLED_RECIPIENT_LIMIT, PROFILE_SCAN_LIMIT, type Campaign, operationKey, validateDraft, isExpired, appendAudit, getSettings, campaignProjection } from "./communityInviteCampaignCore";
import { buildPreview } from "./communityInviteSelection";

import type { CommunityInviteGateMode, CommunityInviteRecipientPolicy } from "../communityInvites";
import type { PaginationOptions } from "convex/server";

export async function campaignDeliverySummary(ctx: QueryCtx, campaign: Campaign) {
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

export async function setCommunityInviteSettingsImpl(ctx: MutationCtx, args: { mode: CommunityInviteGateMode; recipientPolicy?: CommunityInviteRecipientPolicy; controlledProfileIds?: Id<"profiles">[]; maxRecipients?: number }, admin: { label?: string }) {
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
}

export async function getCommunityInviteSettingsImpl(ctx: QueryCtx) {
  const settings = await getSettings(ctx);
  return {
    mode: settings.mode,
    recipientPolicy: settings.recipientPolicy,
    controlledRecipientCount: settings.controlledProfileIds.length,
    maxRecipients: settings.maxRecipients,
    productionEnabled: settings.productionEnabled,
  };
}

export async function createCampaignDraftImpl(ctx: MutationCtx, args: Parameters<typeof validateDraft>[0] & { idempotencyKey: string }, admin: { label?: string }) {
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
}

export async function updateCampaignDraftImpl(ctx: MutationCtx, args: Parameters<typeof validateDraft>[0] & { campaignId: Id<"notificationCampaigns"> }) {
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
}

export async function previewCampaignImpl(ctx: QueryCtx, args: { campaignId: Id<"notificationCampaigns"> }) {
  const campaign = await ctx.db.get(args.campaignId);
  if (!campaign || campaign.type !== "community_invite") throw new ConvexError("Campaign tidak tersedia.");
  if (campaign.status !== "draft" && campaign.status !== "ready") {
    throw new ConvexError("Preview hanya tersedia sebelum campaign dikirim.");
  }
  return await buildPreview(ctx, campaign);
}

export async function prepareCampaignImpl(ctx: MutationCtx, args: { campaignId: Id<"notificationCampaigns"> }, admin: { label?: string }) {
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
}

export async function listCampaignsImpl(ctx: QueryCtx, args: { limit?: number }) {
  const limit = Math.max(1, Math.min(Math.floor(args.limit ?? 25), 50));
  const rows = await ctx.db
    .query("notificationCampaigns")
    .withIndex("by_createdAt")
    .order("desc")
    .take(limit);
  return rows.map(campaignProjection);
}

export async function getCampaignDetailImpl(ctx: QueryCtx, args: { campaignId: Id<"notificationCampaigns">; paginationOpts?: PaginationOptions }) {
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
}
