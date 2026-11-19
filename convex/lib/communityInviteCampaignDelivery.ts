import { ConvexError } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { isPrivilegedClerkUser } from "./profileMemberWorkflow";
import { campaignCanTransition, DEFAULT_COMMUNITY_INVITE_MAX_RECIPIENTS, evaluateCommunityInviteRecipient, isValidCommunityInviteUrl, nextCommunityInviteBatch, resolveCommunityInviteGate, type CommunityInviteSkipReason } from "../communityInvites";
import { createNotification, resolveCanonicalNotificationOwner } from "../notifications";
import { normalizePlpPhone } from "../hermesOnboarding";
import { BATCH_SIZE, PROFILE_SCAN_LIMIT, WEB_INVITATION_BATCH_LIMIT, WEB_INVITATION_JOB_PREFIX, WEB_INVITATION_EXPIRY_MS, type Campaign, type Profile, effectiveRecipientLimit, isExpired, appendAudit, getSettings } from "./communityInviteCampaignCore";
import { hasActiveInviteForProfile, buildSnapshot } from "./communityInviteSelection";
import { isAutomationExecutionEnabled } from "./runtimeEnvironment";
import { enqueueNoonWhatsAppInvitations } from "./hermesInvitationProducer";

declare const process: { env: Record<string, string | undefined> };

export function resolveWebInvitationBatchLimit(value = process.env.PLP_ONBOARDING_BATCH_LIMIT) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0
    ? Math.min(parsed, WEB_INVITATION_BATCH_LIMIT)
    : WEB_INVITATION_BATCH_LIMIT;
}

export function jakartaDateKey(now = Date.now()) {
  return new Date(now + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export async function queueCampaignCore(
  ctx: MutationCtx,
  campaign: Campaign,
  actorLabel: string,
  options: { batchSize?: number; allowBlocked?: boolean } = {},
) {
    if (!isAutomationExecutionEnabled()) {
      throw new ConvexError("Community invitation automation is disabled in this environment.");
    }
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

export async function recordWebAutomationRun(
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

async function handoffNoonWhatsAppInvitations(ctx: MutationCtx, campaignId: Id<"notificationCampaigns">) {
  const result = await enqueueNoonWhatsAppInvitations(ctx, campaignId);
  await ctx.db.patch(campaignId, {
    whatsappOutboxQueuedCount: result.queued,
    whatsappOutboxHeldCount: result.held,
    whatsappOutboxDeduplicatedCount: result.deduplicated,
    whatsappOutboxHandoffAt: Date.now(),
    whatsappOutboxHandoffReason: result.reason,
  });
  return result;
}

export async function latestWebInviteTemplate(ctx: MutationCtx) {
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

export async function webInvitationCandidates(ctx: MutationCtx, limit: number) {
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

export async function queueCampaignImpl(ctx: MutationCtx, args: { campaignId: Id<"notificationCampaigns"> }, admin: { label?: string }) {
  const campaign = await ctx.db.get(args.campaignId);
  if (!campaign || campaign.type !== "community_invite") throw new ConvexError("Campaign tidak tersedia.");
  if (campaign.status === "queued" || campaign.status === "sending" || campaign.status === "completed") {
    const whatsappOutbox = await handoffNoonWhatsAppInvitations(ctx, campaign._id);
    return { campaignId: campaign._id, queued: false as const, ...(whatsappOutbox.reason === "disabled" ? {} : { whatsappOutbox }) };
  }
  if (campaign.status !== "ready") throw new ConvexError("Campaign belum siap dikirim.");
  if (isExpired(campaign)) throw new ConvexError("Campaign sudah kedaluwarsa.");
  const queued = await queueCampaignCore(ctx, campaign, admin.label ?? "Admin PLP");
  const whatsappOutbox = queued.queued
    ? await handoffNoonWhatsAppInvitations(ctx, campaign._id)
    : undefined;
  return { ...queued, ...(whatsappOutbox && whatsappOutbox.reason !== "disabled" ? { whatsappOutbox } : {}) };
}

export async function runNoonInvitationJobImpl(ctx: MutationCtx) {
  if (!isAutomationExecutionEnabled()) {
    return { skipped: true as const, reason: "environment_not_allowed" as const };
  }
  const now = Date.now();
  const batchLimit = resolveWebInvitationBatchLimit();
  const idempotencyKey = `${WEB_INVITATION_JOB_PREFIX}${jakartaDateKey(now)}`;
  const existing = await ctx.db
    .query("notificationCampaigns")
    .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", idempotencyKey))
    .unique();
  if (existing) {
    const whatsappOutbox = ["queued", "sending", "completed", "partial_failed"].includes(existing.status)
      ? await handoffNoonWhatsAppInvitations(ctx, existing._id)
      : undefined;
    return {
      created: false as const,
      campaignId: existing._id,
      status: existing.status,
      batchLimit,
      ...(whatsappOutbox ? { whatsappOutbox } : {}),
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
  const whatsappOutbox = queued.queued
    ? await handoffNoonWhatsAppInvitations(ctx, campaignId)
    : undefined;
  const result = queued.queued ? "queued" : `blocked:${queued.blockedReason}`;
  await recordWebAutomationRun(ctx, { now, result, campaignId });
  return { created: true as const, ...queued, candidateCount: candidates.length, batchLimit, result, whatsappOutbox };
}

export async function processCampaignBatchImpl(ctx: MutationCtx, args: { campaignId: Id<"notificationCampaigns">; batchToken: number }) {
  if (!isAutomationExecutionEnabled()) {
    return { skipped: true as const, reason: "environment_not_allowed" as const };
  }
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
}

export async function resumeCampaignImpl(ctx: MutationCtx, args: { campaignId: Id<"notificationCampaigns"> }, admin: { label?: string }) {
  if (!isAutomationExecutionEnabled()) {
    throw new ConvexError("Community invitation automation is disabled in this environment.");
  }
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
}

export async function cancelCampaignImpl(ctx: MutationCtx, args: { campaignId: Id<"notificationCampaigns"> }, admin: { label?: string }) {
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
}

export async function expireCampaignImpl(ctx: MutationCtx, args: { campaignId: Id<"notificationCampaigns"> }) {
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
}
