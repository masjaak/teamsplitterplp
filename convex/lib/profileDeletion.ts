import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { normalizePlpPhone } from "../hermesOnboarding";

const MAX_DELETE_ROWS = 500;
const MAX_DELETE_WRITES = 5_000;
export const MEMBER_DELETE_CONFIRMATION = "HAPUS MEMBER";

type Bounded<T> = { rows: T[]; complete: boolean };

async function bounded<T>(query: { take: (limit: number) => Promise<T[]> }): Promise<Bounded<T>> {
  const rows = await query.take(MAX_DELETE_ROWS + 1);
  return { rows: rows.slice(0, MAX_DELETE_ROWS), complete: rows.length <= MAX_DELETE_ROWS };
}

async function loadMemberDeletionPlan(ctx: QueryCtx | MutationCtx, profileId: Id<"profiles">) {
  const profile = await ctx.db.get(profileId);
  if (!profile) throw new ConvexError("Profil tidak ditemukan.");
  if (profile.membershipDeletedAt) throw new ConvexError("Member ini sudah dihapus.");
  const adminAccess = await ctx.db.query("adminAccess")
    .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", profile.clerkUserId)).collect();
  if (adminAccess.length > 0) throw new ConvexError("Profil admin tidak dapat dihapus sebagai member.");

  const phone = normalizePlpPhone(profile.whatsappName);
  const [notifications, subscriptions, signedUsers, profileUpdates, claims, importedRows, reviews,
    recipients, joinClaims, outbox, players, tournamentHistory, matchHistory, responses, attendance,
    calendarEngagement, announcementDeliveries, analyticsEvents, merchOrders, auditLogs, hygieneCases] = await Promise.all([
    bounded(ctx.db.query("userNotifications").withIndex("by_recipient_createdAt", (q) => q.eq("recipientClerkUserId", profile.clerkUserId))),
    bounded(ctx.db.query("pushSubscriptions").withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", profile.clerkUserId))),
    bounded(ctx.db.query("signedUsers").withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", profile.clerkUserId))),
    bounded(ctx.db.query("profileUpdateRequests").withIndex("by_profileId_status", (q) => q.eq("profileId", profileId))),
    bounded(ctx.db.query("memberClaims").withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", profile.clerkUserId))),
    bounded(ctx.db.query("memberDatabaseRows").withIndex("by_matchedProfileId", (q) => q.eq("matchedProfileId", profileId))),
    bounded(ctx.db.query("publicReviews").withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", profile.clerkUserId))),
    bounded(ctx.db.query("notificationCampaignRecipients").withIndex("by_profile_createdAt", (q) => q.eq("profileId", profileId))),
    bounded(ctx.db.query("communityInviteJoinClaims").withIndex("by_profile_updatedAt", (q) => q.eq("profileId", profileId))),
    bounded(ctx.db.query("hermesInvitationOutbox").withIndex("by_profile_group", (q) => q.eq("profileId", profileId))),
    bounded(ctx.db.query("players").withIndex("by_profileId", (q) => q.eq("profileId", profileId))),
    bounded(ctx.db.query("playerTournamentHistory").withIndex("by_profileId", (q) => q.eq("profileId", profileId))),
    bounded(ctx.db.query("playerMatchHistory").withIndex("by_profileId", (q) => q.eq("profileId", profileId))),
    bounded(ctx.db.query("tournamentResponses").withIndex("by_clerkUserId_roomId", (q) => q.eq("clerkUserId", profile.clerkUserId))),
    bounded(ctx.db.query("matchAttendance").withIndex("by_clerkUserId_roomId", (q) => q.eq("clerkUserId", profile.clerkUserId))),
    bounded(ctx.db.query("calendarEngagement").withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", profile.clerkUserId))),
    bounded(ctx.db.query("announcementDeliveries").withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", profile.clerkUserId))),
    bounded(ctx.db.query("analyticsEvents").withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", profile.clerkUserId))),
    bounded(ctx.db.query("merchOrders").withIndex("by_profileId", (q) => q.eq("profileId", profileId))),
    bounded(ctx.db.query("profileVerificationAuditLogs").withIndex("by_profileId_createdAt", (q) => q.eq("profileId", profileId))),
    phone
      ? bounded(ctx.db.query("hermesMembershipHygieneCases").withIndex("by_normalizedPhone", (q) => q.eq("normalizedPhone", phone)))
      : Promise.resolve({ rows: [], complete: true }),
  ]);

  const deliveries: Doc<"notificationDeliveries">[] = [];
  let deliveriesComplete = true;
  for (const notification of notifications.rows) {
    const batch = await bounded(ctx.db.query("notificationDeliveries").withIndex("by_notification", (q) => q.eq("notificationId", notification._id)));
    deliveries.push(...batch.rows);
    deliveriesComplete &&= batch.complete && deliveries.length <= MAX_DELETE_ROWS;
    if (!deliveriesComplete) break;
  }
  const groups = [notifications, subscriptions, signedUsers, profileUpdates, claims, importedRows, reviews,
    recipients, joinClaims, outbox, calendarEngagement, announcementDeliveries, analyticsEvents, merchOrders, hygieneCases];
  const retainedHistoryCapped = !deliveriesComplete ||
    [deliveries, players.rows, tournamentHistory.rows, matchHistory.rows, responses.rows,
      attendance.rows, auditLogs.rows].some((rows) => rows.length >= MAX_DELETE_ROWS);
  const retainedTournamentRows = players.rows.length + tournamentHistory.rows.length + matchHistory.rows.length
    + responses.rows.length + attendance.rows.length;
  const pendingJoinClaims = joinClaims.rows.filter((row) => row.status === "pending").length;
  const writes = 1 + notifications.rows.length + subscriptions.rows.length + signedUsers.rows.length
    + profileUpdates.rows.length + claims.rows.length + importedRows.rows.length + reviews.rows.length
    + recipients.rows.length + joinClaims.rows.length + pendingJoinClaims + outbox.rows.length
    + calendarEngagement.rows.length + announcementDeliveries.rows.length + analyticsEvents.rows.length
    + merchOrders.rows.length + hygieneCases.rows.length + 1;
  const complete = groups.every((item) => item.complete) && writes <= MAX_DELETE_WRITES;
  const counts = {
    erase: {
      profileUpdateRequests: profileUpdates.rows.length,
      publicReviews: reviews.rows.length,
      accountCacheRows: signedUsers.rows.length,
      hygieneCases: hygieneCases.rows.length,
    },
    anonymize: {
      inboxNotifications: notifications.rows.length,
      memberClaimHistory: claims.rows.length,
      pushSubscriptionHistory: subscriptions.rows.length,
      linkedImportedRows: importedRows.rows.length,
      campaignRecipientRows: recipients.rows.length,
      joinClaims: joinClaims.rows.length,
      invitationOutboxRows: outbox.rows.length,
      calendarEvents: calendarEngagement.rows.length,
      announcementDeliveries: announcementDeliveries.rows.length,
      analyticsEvents: analyticsEvents.rows.length,
      merchOrders: merchOrders.rows.length,
    },
    retain: {
      profileAuditRows: auditLogs.rows.length,
      claimAuditRows: joinClaims.rows.length,
      tournamentHistoryRows: retainedTournamentRows,
      tournamentResponses: responses.rows.length,
      attendanceRows: attendance.rows.length,
      notificationDeliveryHistory: deliveries.length,
      invitationHistoryRows: outbox.rows.length,
      sharedImportFiles: new Set(importedRows.rows.map((row) => String(row.importId))).size,
    },
  };
  const previewToken = JSON.stringify({ profileId: String(profile._id), updatedAt: profile.updatedAt, counts, retainedHistoryCapped });
  return {
    profile,
    phone,
    tombstoneClerkUserId: `deleted:${String(profile._id)}`,
    complete,
    processingInvitations: outbox.rows.filter((row) => row.status === "processing").length,
    previewToken,
    counts,
    retainedHistoryCapped,
    rows: { notifications: notifications.rows, deliveries, subscriptions: subscriptions.rows, signedUsers: signedUsers.rows,
      profileUpdates: profileUpdates.rows, claims: claims.rows, importedRows: importedRows.rows, reviews: reviews.rows,
      recipients: recipients.rows, joinClaims: joinClaims.rows, outbox: outbox.rows, players: players.rows,
      tournamentHistory: tournamentHistory.rows, matchHistory: matchHistory.rows, responses: responses.rows,
      attendance: attendance.rows, calendarEngagement: calendarEngagement.rows, announcementDeliveries: announcementDeliveries.rows,
      analyticsEvents: analyticsEvents.rows, merchOrders: merchOrders.rows, auditLogs: auditLogs.rows,
      hygieneCases: hygieneCases.rows },
  };
}

export async function getMemberDeletionPreviewImpl(ctx: QueryCtx, profileId: Id<"profiles">) {
  const plan = await loadMemberDeletionPlan(ctx, profileId);
  const canDelete = plan.complete && plan.processingInvitations === 0;
  return {
    profileId: String(plan.profile._id),
    profileName: plan.profile.displayName ?? plan.profile.ingameNicknameDisplay ?? plan.profile.ingameNickname,
    expectedUpdatedAt: plan.profile.updatedAt,
    previewToken: plan.previewToken,
    confirmationPhrase: MEMBER_DELETE_CONFIRMATION,
    canDelete,
    blockReason: !plan.complete ? "too_many_related_records" : plan.processingInvitations > 0 ? "invitation_in_progress" : null,
    counts: plan.counts,
    retentionNotice: `Profile identity and account-scoped private data are scrubbed. Tournament snapshots, attendance, delivery and audit history are retained. Clerk and WhatsApp accounts are not changed; shared source-import files remain intact.${plan.retainedHistoryCapped ? " Some retained-history counts are 500+." : ""}`,
  };
}

export async function deleteMemberImpl(
  ctx: MutationCtx,
  args: { profileId: Id<"profiles">; expectedUpdatedAt: number; previewToken: string; reason: string; confirmationPhrase: string },
  admin: { adminId: Id<"admins">; label?: string },
) {
  const reason = args.reason.trim();
  if (!reason || reason.length > 500) throw new ConvexError("Alasan Hapus Member wajib diisi (maksimal 500 karakter).");
  if (args.confirmationPhrase !== MEMBER_DELETE_CONFIRMATION) throw new ConvexError("Konfirmasi Hapus Member tidak cocok.");
  const plan = await loadMemberDeletionPlan(ctx, args.profileId);
  if (!plan.complete) throw new ConvexError("Terlalu banyak data terkait untuk diproses dalam satu transaksi.");
  if (plan.processingInvitations > 0) throw new ConvexError("Undangan member sedang diproses. Tunggu sampai statusnya selesai.");
  if (plan.profile.updatedAt !== args.expectedUpdatedAt || plan.previewToken !== args.previewToken) {
    throw new ConvexError("Data member atau record terkait telah berubah. Muat ulang dampak Hapus Member.");
  }
  const now = Math.max(Date.now(), plan.profile.updatedAt + 1);
  const tombstoneId = plan.tombstoneClerkUserId;

  for (const notification of plan.rows.notifications) await ctx.db.patch(notification._id, {
    recipientClerkUserId: tombstoneId,
    title: "Deleted member notification",
    body: "",
    actionType: "none",
    actionReference: undefined,
    action: undefined,
    attachments: undefined,
    imageUrl: undefined,
    imageStorageId: undefined,
    sourceReference: undefined,
    dedupeKey: undefined,
  });
  for (const row of plan.rows.profileUpdates) await ctx.db.delete(row._id);
  for (const row of plan.rows.claims) await ctx.db.patch(row._id, {
    clerkUserId: tombstoneId,
    profileId: String(plan.profile._id),
    note: undefined,
    adminNote: undefined,
    requesterName: undefined,
    requesterEmailMasked: undefined,
    updatedAt: now,
  });
  for (const row of plan.rows.reviews) await ctx.db.delete(row._id);
  for (const row of plan.rows.signedUsers) await ctx.db.delete(row._id);
  for (const row of plan.rows.hygieneCases) await ctx.db.delete(row._id);
  for (const row of plan.rows.importedRows) {
    await ctx.db.patch(row._id, {
      displayName: undefined,
      plpUsername: undefined,
      mlbbNickname: undefined,
      mlbbId: undefined,
      role: undefined,
      mainHero: undefined,
      ageRange: undefined,
      rank: undefined,
      rankStars: undefined,
      city: undefined,
      province: undefined,
      email: undefined,
      phone: undefined,
      status: "inactive",
      matchedClerkUserId: undefined,
      matchedProfileId: undefined,
      duplicateKey: undefined,
      rawRow: JSON.stringify({ deleted: true }),
      normalizedSearchText: "deleted member",
      duplicateResolutionNote: undefined,
      note: undefined,
      updatedAt: now,
    });
  }
  for (const row of plan.rows.subscriptions) {
    await ctx.db.patch(row._id, {
      clerkUserId: tombstoneId,
      previousClerkUserId: undefined,
      endpoint: `deleted:${String(row._id)}`,
      p256dh: "",
      auth: "",
      deviceLabel: undefined,
      userAgent: undefined,
      platform: undefined,
      environment: undefined,
      isActive: false,
      invalidatedAt: now,
      inactiveReason: "member_deleted",
      updatedAt: now,
    });
  }
  for (const row of plan.rows.recipients) {
    await ctx.db.patch(row._id, {
      recipientClerkUserId: undefined,
      ...(row.processingState === "pending" ? { processingState: "skipped", skippedAt: now, skipReason: "deactivated" } : {}),
    });
  }
  for (const row of plan.rows.joinClaims) {
    const pending = row.status === "pending";
    await ctx.db.patch(row._id, {
      recipientClerkUserId: tombstoneId,
      reviewNote: undefined,
      ...(pending ? { status: "rejected", reviewedAt: now, rejectedAt: now, reviewedBy: admin.label ?? "Admin PLP", reviewNote: "Member data deleted." } : {}),
      updatedAt: now,
    });
    if (pending) {
      await ctx.db.insert("communityInviteJoinClaimAuditLogs", {
        claimId: row._id,
        campaignId: row.campaignId,
        campaignRecipientId: row.campaignRecipientId,
        action: "rejected",
        actorType: "admin",
        actorLabel: admin.label ?? "Admin PLP",
        attemptCount: row.attemptCount,
        reviewNote: "Member data deleted.",
        createdAt: now,
      });
    }
  }
  for (const row of plan.rows.outbox) {
    if (row.status === "pending" || row.status === "retry") {
      await ctx.db.patch(row._id, { status: "skipped", updatedAt: now, availableAt: now, lastErrorCode: "member_deleted" });
    }
  }
  for (const row of plan.rows.calendarEngagement) await ctx.db.patch(row._id, { clerkUserId: tombstoneId });
  for (const row of plan.rows.announcementDeliveries) await ctx.db.patch(row._id, {
    clerkUserId: undefined,
    memberName: undefined,
    deviceLabel: undefined,
    endpointFingerprint: undefined,
  });
  for (const row of plan.rows.analyticsEvents) await ctx.db.patch(row._id, { clerkUserId: undefined });
  for (const row of plan.rows.merchOrders) await ctx.db.patch(row._id, {
    ownerSubject: tombstoneId,
    contactName: "Deleted member",
    contactPhone: "",
    customerNote: undefined,
  });
  await ctx.db.patch(plan.profile._id, {
    clerkUserId: tombstoneId,
    displayName: "Deleted member",
    plpUsername: undefined,
    discordUsername: undefined,
    whatsappName: "",
    ingameNickname: `deleted-member-${String(plan.profile._id)}`,
    ingameNicknameDisplay: undefined,
    mobileLegendId: "",
    mlbbServer: undefined,
    mlbbId: undefined,
    mlbbServerId: undefined,
    mainRole: "Other",
    secondaryRole: undefined,
    currentRank: "Unknown",
    currentRankStars: undefined,
    usualPlayTime: undefined,
    province: undefined,
    provinceNormalized: undefined,
    cityOrRegency: undefined,
    cityOrRegencyNormalized: undefined,
    district: undefined,
    districtNormalized: undefined,
    alreadyJoinedCommunityGroup: undefined,
    referralName: undefined,
    reasonToJoin: undefined,
    cultureConsent: undefined,
    communityRulesAcceptedAt: undefined,
    notificationConsentAt: undefined,
    maritalStatus: undefined,
    eligibilityAttestedAt: undefined,
    hasChildren: undefined,
    discoverySource: undefined,
    memberStatus: undefined,
    whatsappReconciliationState: undefined,
    whatsappReconciliationRequestedAt: undefined,
    whatsappReconciliationLastCheckedAt: undefined,
    whatsappReconciliationReason: undefined,
    whatsappMembershipProofAt: undefined,
    whatsappMembershipProofSource: undefined,
    whatsappMembershipProofGroupId: undefined,
    needsReviewReason: undefined,
    rejectedReason: undefined,
    bannedReason: undefined,
    submittedAt: undefined,
    approvedAt: undefined,
    approvedBy: undefined,
    membershipDeactivatedAt: now,
    membershipDeletedAt: now,
    membershipDeletedByAdminId: admin.adminId,
    approvalSourceType: undefined,
    rejectedAt: undefined,
    bannedAt: undefined,
    participationStatus: "paused",
    allowNotifications: false,
    moderationStatus: undefined,
    securityFlagCount: undefined,
    lastSecurityFlagAt: undefined,
    calendarConnected: false,
    registrationMode: "solo",
    avatar: undefined,
    updatedAt: now,
  });
  const auditId = await ctx.db.insert("profileVerificationAuditLogs", {
    profileId: plan.profile._id,
    action: "member_deleted",
    actorLabel: admin.label ?? "Admin PLP",
    actorAdminId: admin.adminId,
    beforeStatus: plan.profile.memberStatus ?? undefined,
    afterStatus: "deleted",
    reason,
    createdAt: now,
  });
  return { ok: true as const, profileId: plan.profile._id, deletedAt: now, auditId, counts: plan.counts };
}
