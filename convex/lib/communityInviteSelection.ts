import { ConvexError } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { findMemberVerificationSearchMatch } from "./profileVerificationSearch";
import { isPrivilegedClerkUser } from "./profileMemberWorkflow";
import { maskCommunityInviteUrl, resolveCommunityInviteGate, resolveRecipientSnapshot } from "../communityInvites";
import { resolveCanonicalNotificationOwner } from "../notifications";
import { HARD_RECIPIENT_LIMIT, PROFILE_SCAN_LIMIT, STATUS_LOOKUP_LIMIT, ACTIVE_CAMPAIGN_STATUSES, type Campaign, type Recipient, type Profile, type InviteSelectionFilter, effectiveRecipientLimit, normalizeSelectionFilter, isExpired, getSettings } from "./communityInviteCampaignCore";

export function deriveLatestInviteStatus(input: {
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

export async function latestInviteStatus(ctx: QueryCtx | MutationCtx, profileId: Id<"profiles">) {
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

export async function latestClaimStatus(ctx: QueryCtx | MutationCtx, profileId: Id<"profiles">) {
  const claim = (
    await ctx.db
      .query("communityInviteJoinClaims")
      .withIndex("by_profile_updatedAt", (q) => q.eq("profileId", profileId))
      .order("desc")
      .take(1)
  )[0];
  return claim?.status ?? ("none" as const);
}

export async function loadNeedsReviewSelection(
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

export async function loadCandidateProfiles(ctx: QueryCtx | MutationCtx, campaign: Campaign) {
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

export async function hasActiveInviteForProfile(ctx: QueryCtx | MutationCtx, profileId: Id<"profiles">) {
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

export type Snapshot = Awaited<ReturnType<typeof buildSnapshot>>;

export async function buildSnapshot(ctx: QueryCtx | MutationCtx, campaign: Campaign) {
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

export async function buildPreview(ctx: QueryCtx | MutationCtx, campaign: Campaign) {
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

export async function previewNeedsReviewSelectionImpl(ctx: QueryCtx, args: { selectionFilter?: InviteSelectionFilter }) {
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
}

export async function getNeedsReviewInviteStatusesImpl(ctx: QueryCtx, args: { profileIds: Id<"profiles">[] }) {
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
}
