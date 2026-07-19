import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "../schema";
import { convexModules } from "../test.setup";

const ADMIN_TOKEN = "notification-admin-session-token";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedEligibleProfile(
  t: ReturnType<typeof createTest>,
  clerkUserId: string,
  nickname: string,
) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("profiles", {
      clerkUserId,
      displayName: nickname,
      whatsappName: nickname,
      ingameNickname: nickname,
      mobileLegendId: "123456789",
      mainRole: "Mid",
      currentRank: "Mythic",
      province: "DKI Jakarta",
      cityOrRegency: "Jakarta Selatan",
      reasonToJoin: "Mabar teratur",
      cultureConsent: true,
      memberStatus: "verified_member",
      submittedAt: now,
      approvedAt: now,
      participationStatus: "active",
      allowNotifications: true,
      calendarConnected: false,
      registrationMode: "solo",
      createdAt: now,
      updatedAt: now,
    });
  });
}

async function seedAdmin(t: ReturnType<typeof createTest>) {
  await t.run(async (ctx) => {
    await ctx.db.insert("adminSessions", {
      token: ADMIN_TOKEN,
      label: "Notification test admin",
      expiresAt: Date.now() + 60_000,
      createdAt: Date.now(),
    });
  });
}

const owner = (t: ReturnType<typeof createTest>, clerkUserId: string) =>
  t.withIdentity({ subject: clerkUserId, issuer: "https://clerk.test" });

const notificationInput = (recipientClerkUserId: string, dedupeKey: string) => ({
  recipientClerkUserId,
  type: "system" as const,
  title: "Test Notifikasi Pak Login Pak",
  body: "Pesan ini harus tetap ada walaupun push gagal.",
  priority: "normal" as const,
  actionType: "open_inbox" as const,
  sourceType: "test",
  sourceReference: dedupeKey,
  dedupeKey,
});

describe("Notification Center Stage 1 persistence and authorization", () => {
  it("creates Inbox first, schedules once, and deduplicates a retry", async () => {
    const t = createTest();
    await seedEligibleProfile(t, "user-owner", "owner");

    const first = await t.mutation(
      anyApi.notifications._internalCreate,
      notificationInput("user-owner", "test:owner:1"),
    );
    const retry = await t.mutation(
      anyApi.notifications._internalCreate,
      notificationInput("user-owner", "test:owner:1"),
    );

    expect(first.created).toBe(true);
    expect(retry).toEqual({ notificationId: first.notificationId, created: false });
    const state = await t.run(async (ctx) => ({
      notifications: await ctx.db.query("userNotifications").collect(),
      scheduled: await ctx.db.system.query("_scheduled_functions").collect(),
    }));
    expect(state.notifications).toHaveLength(1);
    expect(state.notifications[0].createdAt).toBeTypeOf("number");
    expect(state.scheduled).toHaveLength(1);
  });

  it("rejects invalid recipient/action/private metadata without scheduling push", async () => {
    const t = createTest();
    await seedEligibleProfile(t, "user-owner", "owner");

    await expect(
      t.mutation(anyApi.notifications._internalCreate, {
        ...notificationInput("", "invalid:recipient"),
      }),
    ).rejects.toThrow();
    for (const patch of [
      { type: "email" },
      { priority: "urgent" },
      { actionType: "open_url" },
    ]) {
      await expect(
        t.mutation(anyApi.notifications._internalCreate, {
          ...notificationInput("user-owner", `invalid:${Object.values(patch)[0]}`),
          ...patch,
        }),
      ).rejects.toThrow();
    }
    await expect(
      t.mutation(anyApi.notifications._internalCreate, {
        ...notificationInput("user-owner", "invalid:url"),
        actionType: "open_room",
        actionReference: "https://evil.example/steal",
      }),
    ).rejects.toThrow();
    await expect(
      t.mutation(anyApi.notifications._internalCreate, {
        ...notificationInput("user-owner", "invalid:metadata"),
        metadata: { email: "private@example.test" },
      }),
    ).rejects.toThrow();
    const scheduled = await t.run((ctx) =>
      ctx.db.system.query("_scheduled_functions").collect(),
    );
    expect(scheduled).toHaveLength(0);
  });

  it("allows only an authorized admin to create one controlled test notification", async () => {
    const t = createTest();
    await seedEligibleProfile(t, "user-owner", "owner");
    await seedAdmin(t);

    await expect(
      t.mutation(anyApi.notifications.createAdminTestNotification, {
        adminToken: "not-an-admin-token",
        recipientClerkUserId: "user-owner",
        idempotencyKey: "admin-test-1",
      }),
    ).rejects.toThrow("Akses admin ditolak.");

    const result = await t.mutation(anyApi.notifications.createAdminTestNotification, {
      adminToken: ADMIN_TOKEN,
      recipientClerkUserId: "user-owner",
      idempotencyKey: "admin-test-1",
    });
    expect(result.inboxCreated).toBe(true);
    expect(result.pushQueued).toBe(true);
  });

  it("rejects signed-out reads and hides another user's notification", async () => {
    const t = createTest();
    await seedEligibleProfile(t, "user-a", "user-a");
    await seedEligibleProfile(t, "user-b", "user-b");
    const created = await t.mutation(
      anyApi.notifications._internalCreate,
      notificationInput("user-b", "owner:b:1"),
    );

    await expect(
      t.query(anyApi.notifications.listMine, {
        paginationOpts: { numItems: 20, cursor: null },
      }),
    ).rejects.toThrow("Unauthorized");
    expect(
      await owner(t, "user-a").query(anyApi.notifications.getMine, {
        notificationId: created.notificationId,
      }),
    ).toBeNull();
    expect(
      await owner(t, "user-a").mutation(anyApi.notifications.markRead, {
        notificationId: created.notificationId,
      }),
    ).toBeNull();
  });

  it("returns only a safe owner projection and marks read idempotently", async () => {
    const t = createTest();
    await seedEligibleProfile(t, "user-owner", "owner");
    const created = await t.mutation(
      anyApi.notifications._internalCreate,
      notificationInput("user-owner", "owner:projection:1"),
    );

    const before = await owner(t, "user-owner").query(anyApi.notifications.unreadSummary, {});
    const detail = await owner(t, "user-owner").query(anyApi.notifications.getMine, {
      notificationId: created.notificationId,
    });
    const first = await owner(t, "user-owner").mutation(anyApi.notifications.markRead, {
      notificationId: created.notificationId,
    });
    const second = await owner(t, "user-owner").mutation(anyApi.notifications.markRead, {
      notificationId: created.notificationId,
    });
    const after = await owner(t, "user-owner").query(anyApi.notifications.unreadSummary, {});

    expect(before).toEqual({ count: 1, capped: false });
    expect(first?.readAt).toBeTypeOf("number");
    expect(second?.readAt).toBe(first?.readAt);
    expect(after).toEqual({ count: 0, capped: false });
    const listAfterRead = await owner(t, "user-owner").query(anyApi.notifications.listMine, {
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(listAfterRead.page[0].readAt).toBe(first?.readAt);
    const json = JSON.stringify(detail);
    expect(json).not.toContain("user-owner");
    expect(json).not.toContain("owner:projection:1");
    expect(json).not.toContain("delivery");
    expect(json).not.toContain("subscription");
  });

  it("paginates newest-first without duplicate or skipped rows and clamps the limit", async () => {
    const t = createTest();
    await seedEligibleProfile(t, "user-owner", "owner");
    for (let index = 0; index < 63; index += 1) {
      await t.mutation(
        anyApi.notifications._internalCreate,
        notificationInput("user-owner", `page:${String(index).padStart(3, "0")}`),
      );
    }

    const seen: string[] = [];
    let cursor: string | null = null;
    let done = false;
    while (!done) {
      const page = await owner(t, "user-owner").query(anyApi.notifications.listMine, {
        paginationOpts: { numItems: 10_000, cursor },
      });
      expect(page.page.length).toBeLessThanOrEqual(50);
      seen.push(...page.page.map((row: { notificationId: string }) => row.notificationId));
      cursor = page.continueCursor;
      done = page.isDone;
    }
    expect(seen).toHaveLength(63);
    expect(new Set(seen).size).toBe(63);
    await expect(
      owner(t, "user-owner").query(anyApi.notifications.listMine, {
        paginationOpts: { numItems: 20, cursor: "not-a-convex-cursor" },
      }),
    ).rejects.toThrow("Cursor Inbox tidak valid.");
  });

  it("caps the bounded unread summary at one hundred rows", async () => {
    const t = createTest();
    await seedEligibleProfile(t, "user-owner", "owner");
    await t.run(async (ctx) => {
      for (let index = 0; index < 105; index += 1) {
        await ctx.db.insert("userNotifications", {
          recipientClerkUserId: "user-owner",
          type: "system",
          title: `Notification ${index}`,
          body: "Unread",
          priority: "normal",
          actionType: "none",
          createdAt: index,
        });
      }
    });
    expect(
      await owner(t, "user-owner").query(anyApi.notifications.unreadSummary, {}),
    ).toEqual({ count: 100, capped: true });
  });
});

describe("Notification delivery state machine", () => {
  it("creates one delivery per device and permits only one controlled retry", async () => {
    const t = createTest();
    await seedEligibleProfile(t, "user-owner", "owner");
    const { notificationId } = await t.mutation(
      anyApi.notifications._internalCreate,
      notificationInput("user-owner", "delivery:1"),
    );
    const subscriptionId = await t.run((ctx) =>
      ctx.db.insert("pushSubscriptions", {
        clerkUserId: "user-owner",
        endpoint: "https://push.example.test/device-1",
        p256dh: "public-key-secret",
        auth: "auth-secret",
        isActive: true,
        subscribedAt: Date.now(),
        lastSeenAt: Date.now(),
      }),
    );

    const first = await t.mutation(anyApi.notifications._internalBeginDelivery, {
      notificationId,
      subscriptionId,
    });
    const concurrent = await t.mutation(anyApi.notifications._internalBeginDelivery, {
      notificationId,
      subscriptionId,
    });
    await t.mutation(anyApi.notifications._internalCompleteDelivery, {
      notificationId,
      subscriptionId,
      status: "failed",
      failureCategory: "network_provider",
    });
    const retry = await t.mutation(anyApi.notifications._internalBeginDelivery, {
      notificationId,
      subscriptionId,
    });
    await t.mutation(anyApi.notifications._internalCompleteDelivery, {
      notificationId,
      subscriptionId,
      status: "sent",
    });
    const afterSent = await t.mutation(anyApi.notifications._internalBeginDelivery, {
      notificationId,
      subscriptionId,
    });

    expect(first).toMatchObject({ shouldSend: true, attemptCount: 1 });
    expect(concurrent.shouldSend).toBe(false);
    expect(retry).toMatchObject({ shouldSend: true, attemptCount: 2 });
    expect(afterSent.shouldSend).toBe(false);
    const deliveries = await t.run((ctx) => ctx.db.query("notificationDeliveries").collect());
    expect(deliveries).toHaveLength(1);
    expect(JSON.stringify(deliveries)).not.toContain("push.example.test");
    expect(JSON.stringify(deliveries)).not.toContain("public-key-secret");
    expect(JSON.stringify(deliveries)).not.toContain("auth-secret");
  });
});
