import { ConvexError } from "convex/values";
import type { MutationCtx } from "./_generated/server";

const EVENT_PREFIX = "PLP V2 E2E";
const HERMES_AGENT_ID = "plp-hermes";

export async function takeBounded<T>(
  query: { take: (limit: number) => Promise<T[]> },
  limit: number,
  label: string,
) {
  const rows = await query.take(limit + 1);
  if (rows.length > limit) {
    throw new ConvexError(`Refusing incomplete E2E cleanup for ${label}.`);
  }
  return rows;
}

export async function cleanProfileFixtures(ctx: MutationCtx, clerkUserIds: string[]) {
  let deletedProfiles = 0;
  const dedupeKeys = new Set<string>();
  for (const clerkUserId of clerkUserIds) {
    const profiles = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .take(2);
    if (profiles.length > 1) throw new ConvexError("E2E Clerk identity has duplicate profiles.");
    const profile = profiles[0];
    if (!profile) continue;
    if (
      !profile.displayName?.startsWith(`${EVENT_PREFIX} Member `) ||
      !profile.ingameNicknameDisplay?.startsWith("T2E2E")
    ) {
      throw new ConvexError("Refusing to delete a profile outside the E2E fixture namespace.");
    }

    const linkedPlayers = await takeBounded(
      ctx.db.query("players").withIndex("by_profileId", (q) => q.eq("profileId", profile._id)),
      100,
      "profile-linked players",
    );
    if (linkedPlayers.length > 0) {
      throw new ConvexError("E2E profile still has player rows after event cleanup.");
    }

    const [
      verificationAudits,
      notifications,
      adminVerificationNotifications,
      subscriptions,
      recipients,
      claims,
      tournamentHistory,
      matchHistory,
    ] = await Promise.all([
      takeBounded(
        ctx.db
          .query("profileVerificationAuditLogs")
          .withIndex("by_profileId_createdAt", (q) => q.eq("profileId", profile._id)),
        250,
        "profile audit rows",
      ),
      takeBounded(
        ctx.db
          .query("userNotifications")
          .withIndex("by_recipient_createdAt", (q) => q.eq("recipientClerkUserId", clerkUserId)),
        500,
        "member notifications",
      ),
      takeBounded(
        ctx.db
          .query("userNotifications")
          .withIndex("by_sourceType_sourceReference", (q) =>
            q.eq("sourceType", "member_verification").eq("sourceReference", String(profile._id)),
          ),
        100,
        "profile-linked admin notifications",
      ),
      takeBounded(
        ctx.db
          .query("pushSubscriptions")
          .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId)),
        100,
        "push subscriptions",
      ),
      takeBounded(
        ctx.db
          .query("notificationCampaignRecipients")
          .withIndex("by_profile_createdAt", (q) => q.eq("profileId", profile._id)),
        250,
        "notification campaign recipients",
      ),
      takeBounded(
        ctx.db
          .query("communityInviteJoinClaims")
          .withIndex("by_profile_updatedAt", (q) => q.eq("profileId", profile._id)),
        100,
        "community invite claims",
      ),
      takeBounded(
        ctx.db
          .query("playerTournamentHistory")
          .withIndex("by_profileId", (q) => q.eq("profileId", profile._id)),
        250,
        "player tournament history",
      ),
      takeBounded(
        ctx.db
          .query("playerMatchHistory")
          .withIndex("by_profileId", (q) => q.eq("profileId", profile._id)),
        500,
        "player match history",
      ),
    ]);

    for (const audit of verificationAudits) {
      if (audit.action === "member_status_changed") {
        dedupeKeys.add(`member-pending-review:${String(profile._id)}:${String(audit._id)}`);
      }
      await ctx.db.delete(audit._id);
    }
    for (const requestStatus of ["pending", "approved", "rejected"] as const) {
      const requests = await takeBounded(
        ctx.db
          .query("profileUpdateRequests")
          .withIndex("by_profileId_status", (q) =>
            q.eq("profileId", profile._id).eq("status", requestStatus),
          ),
        100,
        "profile update requests",
      );
      for (const request of requests) await ctx.db.delete(request._id);
    }
    for (const recipient of recipients) await ctx.db.delete(recipient._id);
    const testNotificationPrefix = `member-pending-review:${String(profile._id)}:`;
    for (const notification of adminVerificationNotifications) {
      if (notification.recipientAdminId === undefined) continue;
      if (!notification.dedupeKey?.startsWith(testNotificationPrefix)) {
        throw new ConvexError(
          "Refusing to delete an admin notification outside the E2E profile fixture.",
        );
      }
      await ctx.db.delete(notification._id);
    }
    for (const claim of claims) {
      const claimAudits = await takeBounded(
        ctx.db
          .query("communityInviteJoinClaimAuditLogs")
          .withIndex("by_claim_createdAt", (q) => q.eq("claimId", claim._id)),
        100,
        "community invite claim audits",
      );
      for (const audit of claimAudits) await ctx.db.delete(audit._id);
      await ctx.db.delete(claim._id);
    }
    for (const row of tournamentHistory) await ctx.db.delete(row._id);
    for (const row of matchHistory) await ctx.db.delete(row._id);
    for (const row of notifications) await ctx.db.delete(row._id);
    for (const row of subscriptions) await ctx.db.delete(row._id);
    await ctx.db.delete(profile._id);
    deletedProfiles += 1;
  }

  if (dedupeKeys.size > 0) {
    const hermesEvents = await takeBounded(
      ctx.db
        .query("hermesEventLog")
        .withIndex("by_agentId_createdAt", (q) => q.eq("agentId", HERMES_AGENT_ID))
        .order("desc"),
      1_000,
      "Hermes event log",
    );
    for (const event of hermesEvents) {
      if (event.targetReference && dedupeKeys.has(event.targetReference)) {
        await ctx.db.delete(event._id);
      }
    }
    for (const dedupeKey of dedupeKeys) {
      const outbound = await takeBounded(
        ctx.db
          .query("hermesOutboundEvents")
          .withIndex("by_agentId_dedupeKey", (q) =>
            q.eq("agentId", HERMES_AGENT_ID).eq("dedupeKey", dedupeKey),
          ),
        2,
        "Hermes outbound events",
      );
      for (const event of outbound) await ctx.db.delete(event._id);
    }
  }

  return deletedProfiles;
}
