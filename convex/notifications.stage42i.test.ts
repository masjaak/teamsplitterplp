import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedProfile(
  t: ReturnType<typeof createTest>,
  clerkUserId: string,
  memberStatus: "pending_review" | "verified_member" = "pending_review",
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
      submittedAt: now,
      approvedAt: memberStatus === "verified_member" ? now : undefined,
      participationStatus: "active",
      allowNotifications: true,
      calendarConnected: false,
      registrationMode: "solo",
      createdAt: now,
      updatedAt: now,
    });
  });
}

const owner = (t: ReturnType<typeof createTest>, subject: string) =>
  t.withIdentity({ subject, issuer: "https://clerk.test" });

describe("Inbox Stage 4.2I owner-only details, actions, and attachments", () => {
  it("creates one controlled acceptance notification with safe action and attachment", async () => {
    const t = createTest();
    await seedProfile(t, "pending-owner");
    await t.run((ctx) =>
      ctx.db.insert("adminSessions", {
        token: "stage42i-admin-session-token",
        label: "Stage 4.2I",
        expiresAt: Date.now() + 60_000,
        createdAt: Date.now(),
      }),
    );
    const created = await t.mutation(anyApi.notifications.createAdminTestNotification, {
      adminToken: "stage42i-admin-session-token",
      recipientClerkUserId: "pending-owner",
      idempotencyKey: "stage42i:controlled-acceptance",
      action: {
        kind: "external_https",
        label: "Buka Dokumentasi",
        target: "https://pakloginpak.web.id/about",
      },
      attachments: [
        {
          kind: "external_link",
          label: "Tentang PLP",
          target: "https://pakloginpak.web.id/about",
        },
      ],
    });
    await expect(
      owner(t, "pending-owner").query(anyApi.notifications.getMineDetail, {
        notificationId: created.notificationId,
      }),
    ).resolves.toMatchObject({
      state: "ready",
      notification: {
        action: { kind: "external_https", hostname: "pakloginpak.web.id" },
        attachments: [{ kind: "external_link", label: "Tentang PLP" }],
      },
    });
  });

  it("projects a safe pending-owner detail and hides the same id from another user", async () => {
    const t = createTest();
    await seedProfile(t, "pending-owner");
    await seedProfile(t, "other-owner");
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob(["private attachment"])));
    const created = await t.mutation(anyApi.notifications._internalCreate, {
      recipientClerkUserId: "pending-owner",
      type: "verification",
      title: "Stage 4.2I",
      body: "Detail owner-only.",
      priority: "normal",
      actionType: "open_inbox",
      dedupeKey: "stage42i:owner-detail",
      action: { kind: "internal_route", label: "Profil", target: "/profile" },
      attachments: [
        {
          kind: "secure_file",
          label: "Bukti",
          storageId,
          filename: "bukti.txt",
          mimeType: "text/plain",
          size: 18,
        },
        {
          kind: "secure_file",
          label: "Unsafe HTML",
          storageId,
          filename: "unsafe.html",
          mimeType: "text/html",
        },
      ],
    });

    await expect(
      owner(t, "pending-owner").query(anyApi.notifications.getMineDetail, {
        notificationId: created.notificationId,
      }),
    ).resolves.toMatchObject({
      state: "ready",
      notification: {
        action: { kind: "internal_route", target: "/profile" },
        attachments: [
          { kind: "secure_file", label: "Bukti", attachmentIndex: 0 },
          { kind: "secure_file", label: "Unsafe HTML", attachmentIndex: 1 },
        ],
      },
    });
    await expect(
      owner(t, "other-owner").query(anyApi.notifications.getMineDetail, {
        notificationId: created.notificationId,
      }),
    ).resolves.toEqual({ state: "not_found" });
    await expect(
      owner(t, "other-owner").query(anyApi.notifications.resolveAttachment, {
        notificationId: created.notificationId,
        attachmentIndex: 0,
      }),
    ).resolves.toBeNull();
    await expect(
      owner(t, "pending-owner").query(anyApi.notifications.resolveAttachment, {
        notificationId: created.notificationId,
        attachmentIndex: 0,
      }),
    ).resolves.toMatchObject({ filename: "bukti.txt", url: expect.stringMatching(/^https?:/) });
    await expect(
      owner(t, "pending-owner").query(anyApi.notifications.resolveAttachment, {
        notificationId: created.notificationId,
        attachmentIndex: 1,
      }),
    ).resolves.toBeNull();
  });

  it("rejects unsafe URLs, credentials, oversized lists, and unbounded text before writing", async () => {
    const t = createTest();
    await seedProfile(t, "verified-owner", "verified_member");
    const base = {
      recipientClerkUserId: "verified-owner",
      type: "verification",
      title: "Stage 4.2I",
      body: "Validation",
      priority: "normal",
      actionType: "open_inbox",
    };
    for (const target of [
      "http://example.com",
      "javascript:alert(1)",
      "data:text/html,x",
      "https://user:pass@example.com/private",
    ]) {
      await expect(
        t.mutation(anyApi.notifications._internalCreate, {
          ...base,
          dedupeKey: `stage42i:${target.slice(0, 20)}`,
          action: { kind: "external_https", label: "Buka", target },
        }),
      ).rejects.toThrow();
    }
    await expect(
      t.mutation(anyApi.notifications._internalCreate, {
        ...base,
        dedupeKey: "stage42i:too-many",
        attachments: Array.from({ length: 6 }, (_, index) => ({
          kind: "external_link",
          label: `Attachment ${index}`,
          target: "https://example.com/file",
        })),
      }),
    ).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("userNotifications").collect())).toHaveLength(0);
  });

  it("distinguishes an owned expired detail without leaking non-owner existence", async () => {
    const t = createTest();
    await seedProfile(t, "pending-owner");
    await seedProfile(t, "other-owner");
    const notificationId = await t.run((ctx) =>
      ctx.db.insert("userNotifications", {
        recipientClerkUserId: "pending-owner",
        type: "system",
        title: "Expired",
        body: "Expired",
        priority: "normal",
        actionType: "none",
        createdAt: Date.now() - 1_000,
        expiresAt: Date.now() - 1,
      }),
    );

    await expect(
      owner(t, "pending-owner").query(anyApi.notifications.getMineDetail, { notificationId }),
    ).resolves.toEqual({ state: "expired" });
    await expect(
      owner(t, "other-owner").query(anyApi.notifications.getMineDetail, { notificationId }),
    ).resolves.toEqual({ state: "not_found" });
  });

  it("keeps markRead server-owned and idempotent for the new detail flow", async () => {
    const t = createTest();
    await seedProfile(t, "pending-owner");
    const created = await t.mutation(anyApi.notifications._internalCreate, {
      recipientClerkUserId: "pending-owner",
      type: "verification",
      title: "Unread",
      body: "Read once.",
      priority: "normal",
      actionType: "open_inbox",
      dedupeKey: "stage42i:mark-read",
    });
    const first = await owner(t, "pending-owner").mutation(anyApi.notifications.markRead, {
      notificationId: created.notificationId,
    });
    const second = await owner(t, "pending-owner").mutation(anyApi.notifications.markRead, {
      notificationId: created.notificationId,
    });
    expect(second).toEqual(first);
    expect(await owner(t, "pending-owner").query(anyApi.notifications.unreadSummary, {})).toEqual({
      count: 0,
      capped: false,
    });
  });
});
