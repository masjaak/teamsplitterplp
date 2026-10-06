import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requireAdmin, requireAdminCapability } from "./admin_auth";
import { requireCurrentClerkUserId } from "./authz";
import { evaluateCommunityInviteRecipient, isValidCommunityInviteUrl, resolveCampaignAvailability, setFirstTimestamp } from "./communityInvites";
import { notificationIsExpired, resolveCanonicalNotificationOwner } from "./notifications";
export { resolveWebInvitationBatchLimit } from "./lib/communityInviteCampaignDelivery";
import { previewNeedsReviewSelectionImpl, getNeedsReviewInviteStatusesImpl } from "./lib/communityInviteSelection";
import { setCommunityInviteSettingsImpl, getCommunityInviteSettingsImpl, createCampaignDraftImpl, updateCampaignDraftImpl, previewCampaignImpl, prepareCampaignImpl, listCampaignsImpl, getCampaignDetailImpl } from "./lib/communityInviteCampaignAdmin";
import { queueCampaignImpl, runNoonInvitationJobImpl, processCampaignBatchImpl, resumeCampaignImpl, cancelCampaignImpl, expireCampaignImpl } from "./lib/communityInviteCampaignDelivery";
import { previewReviewNotificationImpl, sendReviewNotificationImpl } from "./lib/communityInviteReviewNotifications";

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
    return setCommunityInviteSettingsImpl(ctx, args, admin);
  },
});

export const getCommunityInviteSettings = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    return getCommunityInviteSettingsImpl(ctx);
  },
});

export const previewNeedsReviewSelection = query({
  args: {
    adminToken: v.string(),
    selectionFilter: v.optional(selectionFilterValidator),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "member_review");
    return previewNeedsReviewSelectionImpl(ctx, args);
  },
});

export const previewReviewNotification = query({
  args: { adminToken: v.string(), profileIds: v.array(v.id("profiles")) },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "member_review");
    return previewReviewNotificationImpl(ctx, args);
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
    await requireAdminCapability(ctx, args.adminToken, "member_review");
    return sendReviewNotificationImpl(ctx, args);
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
    const admin = (await requireAdminCapability(ctx, args.adminToken, "member_review")).session;
    return createCampaignDraftImpl(ctx, args, admin);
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
    return updateCampaignDraftImpl(ctx, args);
  },
});

export const previewCampaign = query({
  args: { adminToken: v.string(), campaignId: v.id("notificationCampaigns") },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    return previewCampaignImpl(ctx, args);
  },
});

export const prepareCampaign = mutation({
  args: { adminToken: v.string(), campaignId: v.id("notificationCampaigns") },
  handler: async (ctx, args) => {
    const admin = (await requireAdminCapability(ctx, args.adminToken, "member_review")).session;
    return prepareCampaignImpl(ctx, args, admin);
  },
});

export const queueCampaign = mutation({
  args: { adminToken: v.string(), campaignId: v.id("notificationCampaigns") },
  handler: async (ctx, args) => {
    const admin = (await requireAdminCapability(ctx, args.adminToken, "member_review")).session;
    return queueCampaignImpl(ctx, args, admin);
  },
});

export const runNoonInvitationJob = internalMutation({
  args: {},
  handler: async (ctx) => {
    return runNoonInvitationJobImpl(ctx);
  },
});

export const processCampaignBatch = internalMutation({
  args: { campaignId: v.id("notificationCampaigns"), batchToken: v.number() },
  handler: async (ctx, args) => {
    return processCampaignBatchImpl(ctx, args);
  },
});

export const resumeCampaign = mutation({
  args: { adminToken: v.string(), campaignId: v.id("notificationCampaigns") },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    return resumeCampaignImpl(ctx, args, admin);
  },
});

export const cancelCampaign = mutation({
  args: { adminToken: v.string(), campaignId: v.id("notificationCampaigns") },
  handler: async (ctx, args) => {
    const admin = (await requireAdminCapability(ctx, args.adminToken, "member_review")).session;
    return cancelCampaignImpl(ctx, args, admin);
  },
});

export const expireCampaign = internalMutation({
  args: { campaignId: v.id("notificationCampaigns") },
  handler: async (ctx, args) => {
    return expireCampaignImpl(ctx, args);
  },
});

export const listCampaigns = query({
  args: { adminToken: v.string(), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "member_review");
    return listCampaignsImpl(ctx, args);
  },
});

export const getCampaignDetail = query({
  args: {
    adminToken: v.string(),
    campaignId: v.id("notificationCampaigns"),
    paginationOpts: v.optional(paginationOptsValidator),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "member_review");
    return getCampaignDetailImpl(ctx, args);
  },
});

export const getNeedsReviewInviteStatuses = query({
  args: { adminToken: v.string(), profileIds: v.array(v.id("profiles")) },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "member_review");
    return getNeedsReviewInviteStatusesImpl(ctx, args);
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
