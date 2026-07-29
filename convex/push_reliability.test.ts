import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";

const ADMIN_TOKEN = "push-reliability-admin";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedProfile(
  t: ReturnType<typeof createTest>,
  clerkUserId: string,
  memberStatus: "pending_review" | "verified_member" | "rejected",
) {
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("profiles", {
      clerkUserId,
      displayName: clerkUserId,
      whatsappName: clerkUserId,
      ingameNickname: clerkUserId,
      mobileLegendId: "123",
      mainRole: "Mid",
      currentRank: "Mythic",
      province: "DKI Jakarta",
      cityOrRegency: "Jakarta",
      reasonToJoin: "Test",
      cultureConsent: true,
      memberStatus,
      participationStatus: "active",
      allowNotifications: true,
      calendarConnected: false,
      registrationMode: "solo",
      submittedAt: now,
      createdAt: now,
      updatedAt: now,
    });
  });
}

async function seedAdmin(t: ReturnType<typeof createTest>) {
  await t.run((ctx) =>
    ctx.db.insert("adminSessions", {
      token: ADMIN_TOKEN,
      label: "Push reliability",
      expiresAt: Date.now() + 60_000,
      createdAt: Date.now(),
    }),
  );
}

describe("push reliability contracts", () => {
  it("replaces a same-owner VAPID subscription without touching another owner", async () => {
    const previousPublicKey = process.env.VAPID_PUBLIC_KEY;
    process.env.VAPID_PUBLIC_KEY = "current-public-key";
    try {
      const t = createTest();
      const oldEndpoint = "https://push.example/old";
      const foreignEndpoint = "https://push.example/foreign";
      await t.run(async (ctx) => {
        const now = Date.now();
        await ctx.db.insert("pushSubscriptions", {
          clerkUserId: "current-user",
          endpoint: oldEndpoint,
          p256dh: "old-p256dh",
          auth: "old-auth",
          subscribedAt: now,
          lastSeenAt: now,
        });
        await ctx.db.insert("pushSubscriptions", {
          clerkUserId: "other-user",
          endpoint: foreignEndpoint,
          p256dh: "foreign-p256dh",
          auth: "foreign-auth",
          subscribedAt: now,
          lastSeenAt: now,
        });
      });
      const currentUser = t.withIdentity({
        subject: "current-user",
        issuer: "https://clerk.test",
      });
      const input = {
        endpoint: "https://push.example/current",
        p256dh: "current-p256dh",
        auth: "current-auth",
        replacedEndpoint: oldEndpoint,
      };

      await expect(currentUser.mutation(anyApi.push.subscribePush, input)).resolves.toMatchObject({
        ok: true,
        action: "created",
      });
      await expect(currentUser.mutation(anyApi.push.subscribePush, input)).resolves.toMatchObject({
        ok: true,
        action: "updated",
      });
      await currentUser.mutation(anyApi.push.subscribePush, {
        ...input,
        replacedEndpoint: foreignEndpoint,
      });

      const rows = await t.run((ctx) => ctx.db.query("pushSubscriptions").collect());
      expect(rows.filter((row) => row.endpoint === input.endpoint)).toHaveLength(1);
      expect(rows.find((row) => row.endpoint === oldEndpoint)).toMatchObject({
        isActive: false,
        inactiveReason: "vapid_rotated",
      });
      expect(rows.find((row) => row.endpoint === foreignEndpoint)?.isActive).not.toBe(false);
      expect(rows.find((row) => row.endpoint === input.endpoint)).toMatchObject({
        isActive: true,
        vapidKeyVersion: expect.stringMatching(/^vapid:/),
      });
    } finally {
      if (previousPublicKey === undefined) delete process.env.VAPID_PUBLIC_KEY;
      else process.env.VAPID_PUBLIC_KEY = previousPublicKey;
    }
  });

  it("creates Inbox for pending and verified recipients and normalizes a copied room URL", async () => {
    const t = createTest();
    await seedAdmin(t);
    await seedProfile(t, "pending-user", "pending_review");
    await seedProfile(t, "verified-user", "verified_member");
    await seedProfile(t, "rejected-user", "rejected");

    await t.mutation(anyApi.notifications._internalCreateAnnouncement, {
      adminToken: ADMIN_TOKEN,
      title: "Room dibuka",
      body: "Buka detail Inbox lalu masuk ke room.",
      link: "https://pakloginpak.web.id/room/season-3?tab=teams#registered",
      idempotencyKey: "push-reliability:room",
    });

    const notifications = await t.run((ctx) => ctx.db.query("userNotifications").collect());
    expect(notifications).toHaveLength(2);
    expect(notifications.map((row) => row.recipientClerkUserId).sort()).toEqual([
      "pending-user",
      "verified-user",
    ]);

    const pendingRow = notifications.find((row) => row.recipientClerkUserId === "pending-user")!;
    const verifiedRow = notifications.find((row) => row.recipientClerkUserId === "verified-user")!;
    await expect(
      t
        .withIdentity({ subject: "pending-user", issuer: "https://clerk.test" })
        .query(anyApi.notifications.getMineDetail, { notificationId: pendingRow._id }),
    ).resolves.toMatchObject({
      state: "ready",
      notification: { action: null, actionUnavailable: true },
    });
    await expect(
      t
        .withIdentity({ subject: "verified-user", issuer: "https://clerk.test" })
        .query(anyApi.notifications.getMineDetail, { notificationId: verifiedRow._id }),
    ).resolves.toMatchObject({
      state: "ready",
      notification: {
        action: {
          kind: "internal_route",
          target: "/room/season-3?tab=teams#registered",
        },
      },
    });
  });

  it("preserves Unicode plain text and rejects unsafe announcement content", async () => {
    const t = createTest();
    await seedAdmin(t);
    await seedProfile(t, "verified-user", "verified_member");

    await t.mutation(anyApi.notifications._internalCreateAnnouncement, {
      adminToken: ADMIN_TOKEN,
      title: "Turnamen Dibuka 🎉",
      body: "Pendaftaran untuk semua tim dibuka — ayo daftar! 🚀",
      idempotencyKey: "push-reliability:unicode",
    });
    await expect(
      t.mutation(anyApi.notifications._internalCreateAnnouncement, {
        adminToken: ADMIN_TOKEN,
        title: "<b>Announcement</b>",
        body: "Tidak boleh menjadi HTML.",
        idempotencyKey: "push-reliability:html",
      }),
    ).rejects.toThrow("Judul notifikasi tidak valid.");
    await expect(
      t.mutation(anyApi.notifications._internalCreateAnnouncement, {
        adminToken: ADMIN_TOKEN,
        title: "Announcement",
        body: `Pesan\u0000berbahaya`,
        idempotencyKey: "push-reliability:control",
      }),
    ).rejects.toThrow("Isi notifikasi tidak valid.");

    const [notification] = await t.run((ctx) => ctx.db.query("userNotifications").collect());
    expect(notification).toMatchObject({
      title: "Turnamen Dibuka 🎉",
      body: "Pendaftaran untuk semua tim dibuka — ayo daftar! 🚀",
    });
  });

  it("keeps delivery retries idempotent and bounded to three attempts", async () => {
    const t = createTest();
    await seedProfile(t, "verified-user", "verified_member");
    const ids = await t.run(async (ctx) => {
      const now = Date.now();
      const notificationId = await ctx.db.insert("userNotifications", {
        recipientClerkUserId: "verified-user",
        type: "announcement",
        title: "Retry",
        body: "Retry",
        priority: "normal",
        actionType: "open_inbox",
        createdAt: now,
      });
      const subscriptionId = await ctx.db.insert("pushSubscriptions", {
        clerkUserId: "verified-user",
        endpoint: "https://push.example/retry",
        p256dh: "p256dh",
        auth: "auth",
        subscribedAt: now,
        lastSeenAt: now,
      });
      return { notificationId, subscriptionId };
    });

    for (const attemptCount of [1, 2, 3]) {
      await expect(
        t.mutation(anyApi.notifications._internalBeginDelivery, ids),
      ).resolves.toMatchObject({ shouldSend: true, attemptCount });
      await t.mutation(anyApi.notifications._internalCompleteDelivery, {
        ...ids,
        status: "failed",
        failureCategory: "server_error",
      });
    }
    await expect(
      t.mutation(anyApi.notifications._internalBeginDelivery, ids),
    ).resolves.toMatchObject({ shouldSend: false, attemptCount: 3 });
    expect(await t.run((ctx) => ctx.db.query("notificationDeliveries").collect())).toHaveLength(1);
  });

  it("recovers versioned announcement history through notificationId when announcementId is absent", async () => {
    const t = createTest();
    await seedAdmin(t);
    await seedProfile(t, "verified-user", "verified_member");
    const ids = await t.run(async (ctx) => {
      const now = Date.now();
      const announcementId = await ctx.db.insert("pushAnnouncements", {
        title: "Turnamen Season 3 Dibuka",
        body: "Pendaftaran sudah dibuka. Slot terbatas, daftar sekarang.",
        recipientCount: 1,
        successCount: 0,
        failureCount: 0,
        idempotencyKey: "announcement-history-recovery",
        sentAt: now,
      });
      const notificationId = await ctx.db.insert("userNotifications", {
        recipientClerkUserId: "verified-user",
        type: "announcement",
        title: "Turnamen Season 3 Dibuka",
        body: "Pendaftaran sudah dibuka. Slot terbatas, daftar sekarang.",
        priority: "normal",
        actionType: "open_inbox",
        sourceType: "announcement",
        sourceReference: String(announcementId),
        createdAt: now,
        pushDeliveryStatus: "sent",
        pushSubscriptionsFound: 1,
        pushSentCount: 1,
        pushFailedCount: 0,
      });
      const subscriptionId = await ctx.db.insert("pushSubscriptions", {
        clerkUserId: "verified-user",
        endpoint: "https://push.example/history-recovery",
        p256dh: "p256dh",
        auth: "auth",
        deviceLabel: "Android Chrome",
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
        sentAt: now,
      });
      return { announcementId };
    });

    const [history] = await t.query(anyApi.push.listAnnouncementHistory, {
      adminToken: ADMIN_TOKEN,
      limit: 50,
    });
    expect(history).toMatchObject({
      _id: ids.announcementId,
      legacyDeliveryDetails: false,
      inboxRecipientCount: 1,
      deviceAttemptCount: 1,
      successCount: 1,
      failureCount: 0,
    });

    const details = await t.query(anyApi.push.listDeliveriesForAnnouncement, {
      adminToken: ADMIN_TOKEN,
      announcementId: ids.announcementId,
    });
    expect(details).toEqual([
      expect.objectContaining({
        memberName: "verified-user",
        deviceLabel: "Android Chrome",
        status: "delivered",
        resultCategory: "sent",
      }),
    ]);
    expect(JSON.stringify(details)).not.toMatch(/endpoint|clerk/i);

    await expect(
      t.mutation(anyApi.push._internalBackfillAnnouncementDeliveryIds, {}),
    ).resolves.toMatchObject({ patched: 1 });
    const [delivery] = await t.run((ctx) => ctx.db.query("notificationDeliveries").collect());
    expect(delivery.announcementId).toBe(ids.announcementId);
  });

  it("deactivates permanent endpoints with explicit health state", async () => {
    const t = createTest();
    const endpoint = "https://push.example/gone";
    await t.run((ctx) =>
      ctx.db.insert("pushSubscriptions", {
        clerkUserId: "verified-user",
        endpoint,
        p256dh: "p256dh",
        auth: "auth",
        subscribedAt: Date.now(),
        lastSeenAt: Date.now(),
      }),
    );
    await t.mutation(anyApi.push._internalMarkSubscriptionDelivery, {
      endpoint,
      ok: false,
      gone: true,
      failureReason: "subscription_expired",
    });
    const row = (await t.run((ctx) => ctx.db.query("pushSubscriptions").first()))!;
    expect(row).toMatchObject({
      isActive: false,
      inactiveReason: "endpoint_expired",
      lastFailureCode: "subscription_expired",
      consecutiveFailureCount: 1,
    });
    expect(row.invalidatedAt).toEqual(expect.any(Number));
  });
});
