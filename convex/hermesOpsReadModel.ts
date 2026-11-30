import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { evaluateCommunityInviteRecipient } from "./communityInvites";
import {
  HERMES_AGENT_ID,
  getHermesHeartbeatAgeMs,
  getHermesRuntimeHealth,
  resolveHermesFeatureState,
} from "./hermesOpsModel";
import { readOpsAnalytics, startOfJakartaDay } from "./hermesOpsAnalytics";
import { newestByUpdatedAt } from "./hermesOpsUtils";

function normalizeOpsPhone(value: unknown): string | null {
  let digits = String(value ?? "")
    .trim()
    .replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  return /^62\d{8,13}$/.test(digits) ? digits : null;
}

async function hasActiveWebInvite(
  ctx: QueryCtx,
  profileId: Id<"profiles">,
  campaignCache: Map<Id<"notificationCampaigns">, Promise<Doc<"notificationCampaigns"> | null>>,
) {
  const recipients = await ctx.db
    .query("notificationCampaignRecipients")
    .withIndex("by_profile_createdAt", (q) => q.eq("profileId", profileId))
    .order("desc")
    .take(25);
  const campaigns = await Promise.all(
    recipients.map((recipient) => {
      if (!campaignCache.has(recipient.campaignId)) {
        campaignCache.set(recipient.campaignId, ctx.db.get(recipient.campaignId));
      }
      return campaignCache.get(recipient.campaignId)!;
    }),
  );
  return campaigns.some(
    (campaign) =>
      campaign &&
      campaign.type === "community_invite" &&
      ["queued", "sending", "completed"].includes(campaign.status) &&
      (campaign.expiresAt === undefined || campaign.expiresAt > Date.now()),
  );
}

async function readWebSystem(ctx: QueryCtx, now: number) {
  const todayStart = startOfJakartaDay(now);
  const [needsReview, allProfiles, privilegedAccess, settings, todayCampaigns, pendingClaims] =
    await Promise.all([
      ctx.db
        .query("profiles")
        .withIndex("by_memberStatus", (q) => q.eq("memberStatus", "needs_review"))
        .take(5_001),
      ctx.db.query("profiles").take(5_001),
      ctx.db
        .query("adminAccess")
        .withIndex("by_status", (q) => q.eq("status", "active"))
        .collect(),
      ctx.db
        .query("communityInviteSettings")
        .withIndex("by_key", (q) => q.eq("key", "community_invite"))
        .unique(),
      ctx.db
        .query("notificationCampaigns")
        .withIndex("by_createdAt", (q) => q.gte("createdAt", todayStart))
        .order("desc")
        .take(100),
      ctx.db
        .query("communityInviteJoinClaims")
        .withIndex("by_status_claimedAt", (q) => q.eq("status", "pending"))
        .take(5_001),
    ]);
  const privilegedIds = new Set(
    privilegedAccess
      .filter((row) => row.role === "admin" || row.role === "superadmin")
      .map((row) => row.clerkUserId)
      .filter(Boolean),
  );
  const ordinaryNeedsReview = needsReview.filter(
    (profile) => !privilegedIds.has(profile.clerkUserId),
  );
  const phoneCounts = new Map<string, number>();
  for (const profile of allProfiles) {
    const phone = normalizeOpsPhone(profile.whatsappName);
    if (phone) phoneCounts.set(phone, (phoneCounts.get(phone) ?? 0) + 1);
  }
  const campaignCache = new Map<Id<"notificationCampaigns">, Promise<Doc<"notificationCampaigns"> | null>>();
  let eligibleForWebInvitation = 0;
  for (const profile of needsReview) {
    if (privilegedIds.has(profile.clerkUserId)) continue;
    const phone = normalizeOpsPhone(profile.whatsappName);
    if (phone && (phoneCounts.get(phone) ?? 0) > 1) continue;
    if (evaluateCommunityInviteRecipient(profile).status !== "eligible") continue;
    if (!(await hasActiveWebInvite(ctx, profile._id, campaignCache))) eligibleForWebInvitation += 1;
  }
  let invitedToday = 0;
  for (const campaign of todayCampaigns) {
    if (campaign.type !== "community_invite") continue;
    const recipients = await ctx.db
      .query("notificationCampaignRecipients")
      .withIndex("by_campaign", (q) => q.eq("campaignId", campaign._id))
      .take(5_001);
    invitedToday += recipients.filter(
      (recipient) => recipient.inboxCreatedAt !== undefined && recipient.inboxIdempotent !== true,
    ).length;
  }
  const dailyCampaign = todayCampaigns.find((campaign) =>
    campaign.idempotencyKey.startsWith("web-community-invite:"),
  );
  const lastRunAt = settings?.lastWebAutomationRunAt ?? dailyCampaign?.createdAt ?? null;
  const nextRunBase = todayStart + 12 * 60 * 60 * 1000;
  const nextRunAt = now < nextRunBase ? nextRunBase : nextRunBase + 24 * 60 * 60 * 1000;
  return {
    status: "Operational" as const,
    needsReviewCount: ordinaryNeedsReview.length,
    eligibleForWebInvitation,
    invitedToday,
    waitingForWhatsAppVerification: allProfiles.filter(
      (profile) =>
        !privilegedIds.has(profile.clerkUserId) &&
        profile.whatsappReconciliationState === "WAITING_WHATSAPP_RECONCILIATION",
    ).length,
    joinClaims: pendingClaims.length,
    invitationJob: {
      lastRunAt,
      nextRunAt,
      lastResult: settings?.lastWebAutomationResult ?? dailyCampaign?.status ?? null,
      campaignStatus: dailyCampaign?.status ?? null,
      batchLimit: 10,
    },
  };
}

export async function readOpsDashboard(
  ctx: QueryCtx,
  requestedAgentId?: string,
  summaryOnly = false,
) {
  const agentId = requestedAgentId?.trim() || HERMES_AGENT_ID;
  const now = Date.now();
  const agents = await ctx.db
    .query("hermesAgents")
    .withIndex("by_agentId", (q) => q.eq("agentId", agentId))
    .take(20);
  const agent = newestByUpdatedAt(agents);
  const flags = await ctx.db
    .query("hermesFeatureFlags")
    .withIndex("by_agentId", (q) => q.eq("agentId", agentId))
    .collect();
  const events = summaryOnly ? [] : await ctx.db
    .query("hermesEventLog")
    .withIndex("by_agentId_createdAt", (q) => q.eq("agentId", agentId))
    .order("desc")
    .take(20);
  const observability = summaryOnly ? undefined : await readOpsAnalytics(ctx, agentId, now);
  const lastHeartbeatAt = agent?.lastHeartbeatAt;

  return {
    agent: agent
      ? {
          agentId: agent.agentId,
          name: agent.name,
          environment: agent.environment ?? null,
          version: agent.version ?? null,
          capabilities: agent.capabilities ?? [],
          lastHeartbeatAt: lastHeartbeatAt ?? null,
          whatsappConnected: agent.whatsappConnected ?? null,
          queueDepth: agent.queueDepth ?? null,
          lastActivityAt: agent.lastActivityAt ?? null,
          lastActivityType: agent.lastActivityType ?? null,
          runtimeStartedAt: agent.runtimeStartedAt ?? null,
          opsHealth: agent.opsHealth ?? null,
          tournamentOps: agent.tournamentOps ?? null,
        }
      : null,
    runtimeHealth: getHermesRuntimeHealth(lastHeartbeatAt, now),
    heartbeatAgeMs: getHermesHeartbeatAgeMs(lastHeartbeatAt, now),
    features: resolveHermesFeatureState(
      agentId,
      flags.map((flag) => ({
        featureKey: flag.featureKey,
        enabled: flag.enabled,
        updatedAt: flag.updatedAt,
      })),
      agent?.capabilities ?? [],
    ),
    events: events.map((event) => ({
      eventType: event.eventType,
      category: event.category,
      status: event.status,
      targetType: event.targetType ?? null,
      targetReference: event.targetReference ?? null,
      message: event.message ?? null,
      createdAt: event.createdAt,
      processedAt: event.processedAt ?? null,
      errorCode: event.errorCode ?? null,
      errorSummary: event.errorSummary ?? null,
    })),
    observability: observability ? {
      periods: observability.periods,
      topIntents: observability.topIntents,
      needsAttention: observability.needsAttention,
      learningSuggestions: observability.learningSuggestions,
      responseQuality: observability.responseQuality,
    } : undefined,
    webSystem: summaryOnly ? undefined : await readWebSystem(ctx, now),
  };
}
