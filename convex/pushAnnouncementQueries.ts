import type { QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { summarizeAnnouncementDelivery } from "../src/lib/announcement-delivery-summary";

type RoomLookupRow = { roomCode: string };

function extractRoomCodeFromAnnouncementLink(link: string | undefined): string | null {
  const raw = String(link ?? "").trim();
  if (!raw) return null;

  const path = raw.startsWith("/") ? raw : raw.replace(/^https?:\/\/[^/]+/i, "");
  const match = path.match(/^\/room\/([^/?#]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export function projectAnnouncementForPublicHome(
  row: {
    _id: unknown;
    title: string;
    body: string;
    link?: string;
    imageUrl?: string;
    sentAt: number;
  },
  existingRooms: readonly RoomLookupRow[],
) {
  const roomCode = extractRoomCodeFromAnnouncementLink(row.link);
  const roomExists =
    !roomCode ||
    existingRooms.some((room) => room.roomCode.toLowerCase() === roomCode.toLowerCase());

  return {
    _id: row._id,
    title: row.title,
    body: row.body,
    link: roomExists ? row.link : undefined,
    linkUnavailable: !roomExists,
    imageUrl: row.imageUrl,
    sentAt: row.sentAt,
  };
}

export async function getAnnouncementHistory(ctx: QueryCtx, limit: number | undefined) {
  const max = Math.min(Math.max(Math.floor(limit ?? 50), 1), 50);
  const rows = await ctx.db
    .query("pushAnnouncements")
    .withIndex("by_sentAt")
    .order("desc")
    .take(max);
  return await Promise.all(
    rows.map(async (row) => {
      const [recipients, deliveries] = await Promise.all([
        ctx.db
          .query("userNotifications")
          .withIndex("by_sourceType_sourceReference", (q) =>
            q.eq("sourceType", "announcement").eq("sourceReference", String(row._id)),
          )
          .collect(),
        ctx.db
          .query("notificationDeliveries")
          .withIndex("by_announcement", (q) => q.eq("announcementId", row._id))
          .collect(),
      ]);
      const legacyDeliveryDetails =
        !row.idempotencyKey && recipients.length === 0 && deliveries.length === 0;
      const summary =
        deliveries.length > 0
          ? summarizeAnnouncementDelivery({
              inboxRecipients: recipients,
              deviceDeliveries: deliveries,
            })
          : {
              inboxRecipientCount: recipients.length,
              pushReadyMemberCount: recipients.filter(
                (recipient) => (recipient.pushSubscriptionsFound ?? 0) > 0,
              ).length,
              profilesWithoutSubscription: recipients.filter(
                (recipient) => recipient.pushDeliveryStatus === "no_subscription",
              ).length,
              deviceAttemptCount: recipients.reduce(
                (total, recipient) => total + (recipient.pushSubscriptionsFound ?? 0),
                0,
              ),
              sentCount: recipients.reduce(
                (total, recipient) => total + (recipient.pushSentCount ?? 0),
                0,
              ),
              invalidEndpointCount: row.invalidEndpointCount ?? 0,
              temporaryFailureCount: row.temporaryFailureCount ?? 0,
              configIncidentCount: row.configIncidentCount ?? 0,
              permanentFailureCount: row.permanentFailureCount ?? 0,
              retryCount: row.retryCount ?? 0,
              operationState: recipients.some(
                (recipient) => recipient.pushDeliveryStatus === "queued",
              )
                ? ("retrying" as const)
                : ("completed" as const),
            };
      const recoveredFailureCount =
        deliveries.length > 0
          ? summary.invalidEndpointCount +
            summary.temporaryFailureCount +
            summary.configIncidentCount
          : recipients.reduce((total, recipient) => total + (recipient.pushFailedCount ?? 0), 0);
      return {
        ...row,
        ...summary,
        successCount: summary.sentCount,
        failureCount: recoveredFailureCount,
        recipientCount: summary.inboxRecipientCount,
        legacyDeliveryDetails,
        deliveryLinkRepairNeeded:
          !legacyDeliveryDetails && deliveries.length === 0 && summary.deviceAttemptCount > 0,
        deliveryRecordingError:
          !legacyDeliveryDetails && recipients.length === 0 && row.recipientCount > 0,
      };
    }),
  );
}

export async function getAnnouncementDeliveryRows(ctx: QueryCtx, announcementId: Id<"pushAnnouncements">) {
  const recipients = await ctx.db
    .query("userNotifications")
    .withIndex("by_sourceType_sourceReference", (q) =>
      q.eq("sourceType", "announcement").eq("sourceReference", String(announcementId)),
    )
    .collect();
  const linkedRows = await ctx.db
    .query("notificationDeliveries")
    .withIndex("by_announcement", (q) => q.eq("announcementId", announcementId))
    .collect();
  const canonicalRows =
    linkedRows.length > 0
      ? linkedRows
      : // ponytail: bounded recovery for ≤303 recipients; remove after production backfill
        // verifies every announcement delivery has announcementId.
        (
          await Promise.all(
            recipients.map((recipient) =>
              ctx.db
                .query("notificationDeliveries")
                .withIndex("by_notification", (q) => q.eq("notificationId", recipient._id))
                .collect(),
            ),
          )
        ).flat();
  if (canonicalRows.length > 0 || recipients.length > 0) {
    const profiles = await ctx.db.query("profiles").collect();
    const recipientById = new Map(recipients.map((recipient) => [recipient._id, recipient]));
    const rows = await Promise.all(
      canonicalRows.map(async (row) => {
        const subscription = await ctx.db.get(row.subscriptionId);
        const recipient = recipientById.get(row.notificationId);
        const profile = profiles.find(
          (candidate) =>
            candidate.clerkUserId ===
            (recipient?.recipientClerkUserId ?? subscription?.clerkUserId),
        );
        const resultCategory =
          row.status === "sent"
            ? "sent"
            : row.status === "subscription_expired"
              ? "invalid_endpoint"
              : row.failureCategory === "vapid_auth"
                ? "configuration_failure"
                : row.status === "queued"
                  ? "retrying"
                  : "temporary_failure";
        return {
          _id: String(row._id),
          profileKey: String(row.notificationId),
          memberName: profile?.ingameNickname ?? null,
          deviceLabel: subscription?.deviceLabel ?? null,
          status:
            row.status === "sent"
              ? ("delivered" as const)
              : row.status === "skipped"
                ? ("skipped" as const)
                : ("failed" as const),
          resultCategory,
          errorCode: row.failureCode ?? row.failureCategory ?? null,
          errorMessage:
            resultCategory === "sent"
              ? "Push accepted oleh provider."
              : resultCategory === "invalid_endpoint"
                ? "Endpoint sudah mati atau kedaluwarsa."
                : resultCategory === "configuration_failure"
                  ? "Provider menolak konfigurasi push."
                  : resultCategory === "retrying"
                    ? "Menunggu retry terjadwal."
                    : "Gangguan provider sementara.",
          retryCount: Math.max(0, row.attemptCount - 1),
          createdAt: row.lastAttemptAt ?? row.createdAt,
        };
      }),
    );
    for (const recipient of recipients) {
      if (recipient.pushDeliveryStatus !== "no_subscription") continue;
      const profile = profiles.find(
        (candidate) => candidate.clerkUserId === recipient.recipientClerkUserId,
      );
      rows.push({
        _id: String(recipient._id),
        profileKey: String(recipient._id),
        memberName: profile?.ingameNickname ?? null,
        deviceLabel: null,
        status: "skipped",
        resultCategory: "no_subscription",
        errorCode: null,
        errorMessage: "Inbox delivered; tidak ada subscription aktif.",
        retryCount: 0,
        createdAt: recipient.pushLastAttemptAt ?? recipient.createdAt,
      });
    }
    return rows.sort(
      (a, b) =>
        (a.status === "failed" ? 0 : a.status === "skipped" ? 1 : 2) -
          (b.status === "failed" ? 0 : b.status === "skipped" ? 1 : 2) ||
        a.createdAt - b.createdAt,
    );
  }
  const rows = await ctx.db
    .query("announcementDeliveries")
    .withIndex("by_announcement", (q) => q.eq("announcementId", announcementId))
    .collect();
  // Failed first, then skipped, then delivered — admin's eye lands
  // on what needs attention.
  const order: Record<string, number> = {
    failed: 0,
    skipped: 1,
    delivered: 2,
  };
  rows.sort(
    (a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || a.createdAt - b.createdAt,
  );
  return rows.map((r) => ({
    _id: String(r._id),
    profileKey: String(r._id),
    memberName: r.memberName ?? null,
    deviceLabel: r.deviceLabel ?? null,
    status: r.status,
    resultCategory: r.status === "delivered" ? "sent" : (r.errorCode ?? r.status),
    errorCode: r.errorCode ?? null,
    errorMessage: r.errorMessage ?? null,
    retryCount: 0,
    createdAt: r.createdAt,
  }));
}
