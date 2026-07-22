import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { notificationIsExpired } from "./notifications";
import schema from "./schema";
import { convexModules } from "./test.setup";

const RETENTION_MS = 48 * 60 * 60 * 1000;

function createTest() {
  return convexTest(schema, convexModules);
}

const owner = (t: ReturnType<typeof createTest>) =>
  t.withIdentity({ subject: "stage21-owner", issuer: "https://clerk.test" });

async function seedOwner(t: ReturnType<typeof createTest>) {
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("profiles", {
      clerkUserId: "stage21-owner",
      displayName: "Stage 2.1 Owner",
      whatsappName: "Stage 2.1 Owner",
      ingameNickname: "stage21-owner",
      mobileLegendId: "123456789",
      mainRole: "Mid",
      currentRank: "Mythic",
      province: "DKI Jakarta",
      cityOrRegency: "Jakarta Selatan",
      reasonToJoin: "Mabar",
      cultureConsent: true,
      memberStatus: "verified_member",
      participationStatus: "active",
      allowNotifications: true,
      calendarConnected: false,
      registrationMode: "solo",
      submittedAt: now,
      approvedAt: now,
      createdAt: now,
      updatedAt: now,
    });
  });
}

const notificationInput = (dedupeKey: string, expiresAt?: number) => ({
  recipientClerkUserId: "stage21-owner",
  type: "system" as const,
  title: "Stage 2.1 notification",
  body: "Notification retention regression coverage.",
  priority: "normal" as const,
  actionType: "open_inbox" as const,
  sourceType: "stage21_test",
  sourceReference: dedupeKey,
  dedupeKey,
  expiresAt,
});

describe("Inbox Stage 2.1 retention contract", () => {
  // Lifecycle: active -> expired at the exact server boundary -> purged.
  // Legacy rows use createdAt + 48h until the bounded purge removes them.
  it.each([
    ["active", { createdAt: 1_000, expiresAt: 2_000 }, 1_999, false],
    ["expires at its exact boundary", { createdAt: 1_000, expiresAt: 2_000 }, 2_000, true],
    ["expires legacy rows at createdAt plus 48 hours", { createdAt: 1_000 }, 1_000 + RETENTION_MS, true],
  ])("%s", (_name, notification, now, expected) => {
    expect(notificationIsExpired(notification, now)).toBe(expected);
  });

  it("assigns a server-owned 48-hour expiry, clamps longer producer input, and preserves it on retry", async () => {
    const t = createTest();
    await seedOwner(t);

    const defaultCreated = await t.mutation(
      anyApi.notifications._internalCreate,
      notificationInput("stage21:default"),
    );
    const longerCreated = await t.mutation(
      anyApi.notifications._internalCreate,
      notificationInput("stage21:longer", Date.now() + RETENTION_MS * 2),
    );
    const retry = await t.mutation(
      anyApi.notifications._internalCreate,
      notificationInput("stage21:longer", Date.now() + RETENTION_MS * 3),
    );
    const rows = await t.run(async (ctx) => ({
      defaultRow: await ctx.db.get(defaultCreated.notificationId),
      longerRow: await ctx.db.get(longerCreated.notificationId),
    }));

    expect(rows.defaultRow?.expiresAt).toBe(rows.defaultRow!.createdAt + RETENTION_MS);
    expect(rows.longerRow?.expiresAt).toBe(rows.longerRow!.createdAt + RETENTION_MS);
    expect(retry).toEqual({ notificationId: longerCreated.notificationId, created: false });
    expect((await t.run((ctx) => ctx.db.get(longerCreated.notificationId)))?.expiresAt).toBe(
      rows.longerRow?.expiresAt,
    );
  });

  it("hides expired and legacy-expired rows everywhere and refuses to mark them read", async () => {
    const t = createTest();
    await seedOwner(t);
    const active = await t.mutation(
      anyApi.notifications._internalCreate,
      notificationInput("stage21:active"),
    );
    const expiredIds = await t.run(async (ctx) => {
      const now = Date.now();
      const explicit = await ctx.db.insert("userNotifications", {
        recipientClerkUserId: "stage21-owner",
        type: "system",
        title: "Expired",
        body: "Expired",
        priority: "normal",
        actionType: "none",
        createdAt: now - RETENTION_MS,
        expiresAt: now,
      });
      const legacy = await ctx.db.insert("userNotifications", {
        recipientClerkUserId: "stage21-owner",
        type: "system",
        title: "Legacy expired",
        body: "Legacy expired",
        priority: "normal",
        actionType: "none",
        createdAt: now - RETENTION_MS - 1,
      });
      return { explicit, legacy };
    });

    const inbox = await owner(t).query(anyApi.notifications.listMine, {
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(inbox.page.map((row: { notificationId: string }) => row.notificationId)).toEqual([
      active.notificationId,
    ]);
    expect(await owner(t).query(anyApi.notifications.unreadSummary, {})).toEqual({
      count: 1,
      capped: false,
    });
    expect(
      await owner(t).query(anyApi.notifications.getMine, { notificationId: expiredIds.explicit }),
    ).toBeNull();
    expect(
      await owner(t).query(anyApi.notifications.getMine, { notificationId: expiredIds.legacy }),
    ).toBeNull();
    expect(
      await owner(t).mutation(anyApi.notifications.markRead, { notificationId: expiredIds.explicit }),
    ).toBeNull();
    expect((await t.run((ctx) => ctx.db.get(expiredIds.explicit)))?.readAt).toBeUndefined();
  });

  it("purges expired notification deliveries without deleting campaign audit or unrelated records", async () => {
    const t = createTest();
    await seedOwner(t);
    const state = await t.run(async (ctx) => {
      const now = Date.now();
      const notificationId = await ctx.db.insert("userNotifications", {
        recipientClerkUserId: "stage21-owner",
        type: "system",
        title: "Expired",
        body: "Expired",
        priority: "normal",
        actionType: "none",
        createdAt: now - RETENTION_MS,
        expiresAt: now,
      });
      const activeNotificationId = await ctx.db.insert("userNotifications", {
        recipientClerkUserId: "stage21-owner",
        type: "system",
        title: "Active",
        body: "Active",
        priority: "normal",
        actionType: "none",
        createdAt: now,
        expiresAt: now + RETENTION_MS,
      });
      const subscriptionId = await ctx.db.insert("pushSubscriptions", {
        clerkUserId: "stage21-owner",
        endpoint: "https://push.example.test/stage21",
        p256dh: "p256dh",
        auth: "auth",
        subscribedAt: now,
        lastSeenAt: now,
      });
      await ctx.db.insert("notificationDeliveries", {
        notificationId,
        subscriptionId,
        channel: "push",
        status: "sent",
        attemptCount: 1,
        createdAt: now,
      });
      await ctx.db.insert("notificationDeliveries", {
        notificationId: activeNotificationId,
        subscriptionId,
        channel: "push",
        status: "sent",
        attemptCount: 1,
        createdAt: now,
      });
      const campaignId = await ctx.db.insert("notificationCampaigns", {
        type: "community_invite",
        title: "Stage 2.1 audit",
        notificationTitle: "Stage 2.1 audit",
        body: "Audit only",
        status: "completed",
        recipientMode: "selected",
        inviteUrl: "https://chat.whatsapp.com/AbCdEf123456",
        createdBy: "Stage 2.1",
        createdAt: now,
        updatedAt: now,
        idempotencyKey: "stage21-campaign-audit",
      });
      const recipientId = await ctx.db.insert("notificationCampaignRecipients", {
        campaignId,
        recipientClerkUserId: "stage21-owner",
        eligibilitySnapshot: "eligible",
        processingState: "inbox_created",
        notificationId,
        createdAt: now,
        inboxCreatedAt: now,
        openedAt: now,
        ctaClickedAt: now,
      });
      const auditId = await ctx.db.insert("communityInviteAuditLogs", {
        campaignId,
        action: "completed",
        createdAt: now,
      });
      return { notificationId, activeNotificationId, campaignId, recipientId, auditId };
    });

    await t.mutation(anyApi.notifications._internalPurgeExpired, {});
    await t.mutation(anyApi.notifications._internalPurgeExpired, {});
    const after = await t.run(async (ctx) => ({
      expired: await ctx.db.get(state.notificationId),
      active: await ctx.db.get(state.activeNotificationId),
      deliveries: await ctx.db.query("notificationDeliveries").collect(),
      campaign: await ctx.db.get(state.campaignId),
      recipient: await ctx.db.get(state.recipientId),
      audit: await ctx.db.get(state.auditId),
    }));

    expect(after.expired).toBeNull();
    expect(after.active).not.toBeNull();
    expect(after.deliveries).toHaveLength(1);
    expect(after.deliveries[0].notificationId).toBe(state.activeNotificationId);
    expect(after.campaign).not.toBeNull();
    expect(after.recipient).toMatchObject({
      openedAt: expect.any(Number),
      ctaClickedAt: expect.any(Number),
    });
    expect(after.recipient?.notificationId).toBeUndefined();
    expect(after.audit).not.toBeNull();
  });

  it("keeps cleanup internal, indexed, bounded, and hourly", () => {
    const notifications = readFileSync("convex/notifications.ts", "utf8");
    const cleanupStart = notifications.indexOf("async function expiredCleanupCandidates");
    const cleanupEnd = notifications.indexOf("export const _internalGetSubscriptionsForRecipient", cleanupStart);
    const cleanup = notifications.slice(cleanupStart, cleanupEnd);
    const crons = readFileSync("convex/crons.ts", "utf8");
    expect(cleanup).toContain("internalMutation");
    expect(cleanup).toContain('withIndex("by_expiresAt"');
    expect(cleanup).toContain("CLEANUP_NOTIFICATION_BATCH_SIZE");
    expect(cleanup).toContain("CLEANUP_DELIVERY_BATCH_SIZE");
    expect(cleanup).not.toContain(".collect()");
    expect(crons).toContain('"purge-expired-inbox-notifications"');
    expect(crons).toContain("{ hours: 1 }");
  });
});
