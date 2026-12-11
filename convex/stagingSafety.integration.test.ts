import { afterEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { resolveAnnouncementAction } from "./notificationAdminOps";
import { enqueueHermesOperationalEvent } from "./hermesOps";
import { createTestAdmin } from "./test_admin_helpers";
import { createNotification } from "./notificationModel";

const environmentKeys = [
  "PLP_RUNTIME_ENVIRONMENT",
  "PLP_EXPECTED_CONVEX_CLOUD_URL",
  "PLP_EXPECTED_CONVEX_SITE_URL",
  "CONVEX_CLOUD_URL",
  "CONVEX_SITE_URL",
  "APP_ORIGIN",
  "PLP_EXPECTED_APP_ORIGIN",
  "CLERK_JWT_ISSUER_DOMAIN",
  "PLP_EXPECTED_CLERK_JWT_ISSUER_DOMAIN",
  "PLP_SIDE_EFFECTS_MODE",
  "PLP_CRON_MODE",
  "VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
  "VAPID_SUBJECT",
  "GOOGLE_SHEETS_SPREADSHEET_ID",
  "GOOGLE_SERVICE_ACCOUNT_EMAIL",
  "GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY",
  "GOOGLE_SERVICE_ACCOUNT_JSON",
] as const;

const saved = new Map<string, string | undefined>();

function setEnvironment(values: Record<string, string | undefined>) {
  for (const key of environmentKeys) {
    if (!saved.has(key)) saved.set(key, process.env[key]);
    const value = values[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function stagingEnvironment() {
  setEnvironment({
    PLP_RUNTIME_ENVIRONMENT: "staging",
    PLP_EXPECTED_CONVEX_CLOUD_URL: "https://tournament-v2-staging.convex.cloud",
    PLP_EXPECTED_CONVEX_SITE_URL: "https://tournament-v2-staging.convex.site",
    CONVEX_CLOUD_URL: "https://tournament-v2-staging.convex.cloud",
    CONVEX_SITE_URL: "https://tournament-v2-staging.convex.site",
    APP_ORIGIN: "https://teamsplitterplp-staging.vercel.app",
    PLP_EXPECTED_APP_ORIGIN: "https://teamsplitterplp-staging.vercel.app",
    CLERK_JWT_ISSUER_DOMAIN: "https://plp-staging.clerk.accounts.example",
    PLP_EXPECTED_CLERK_JWT_ISSUER_DOMAIN: "https://plp-staging.clerk.accounts.example",
    PLP_SIDE_EFFECTS_MODE: "disabled",
    PLP_CRON_MODE: "disabled",
    VAPID_PUBLIC_KEY: "synthetic-public-key",
    VAPID_PRIVATE_KEY: "synthetic-private-key",
    VAPID_SUBJECT: "mailto:staging@example.test",
  });
}

function unknownEnvironment() {
  setEnvironment({
    VAPID_PUBLIC_KEY: "synthetic-public-key",
    VAPID_PRIVATE_KEY: "synthetic-private-key",
    VAPID_SUBJECT: "mailto:staging@example.test",
  });
}

function productionEnvironment() {
  setEnvironment({
    PLP_RUNTIME_ENVIRONMENT: "production",
    PLP_EXPECTED_CONVEX_CLOUD_URL: "https://mellow-ermine-742.convex.cloud",
    PLP_EXPECTED_CONVEX_SITE_URL: "https://mellow-ermine-742.convex.site",
    CONVEX_CLOUD_URL: "https://mellow-ermine-742.convex.cloud",
    CONVEX_SITE_URL: "https://mellow-ermine-742.convex.site",
    APP_ORIGIN: "https://pakloginpak.web.id",
    PLP_EXPECTED_APP_ORIGIN: "https://pakloginpak.web.id",
    CLERK_JWT_ISSUER_DOMAIN: "https://plp-production.clerk.accounts.example",
    PLP_EXPECTED_CLERK_JWT_ISSUER_DOMAIN: "https://plp-production.clerk.accounts.example",
    PLP_SIDE_EFFECTS_MODE: "production",
    PLP_CRON_MODE: "production",
  });
}

afterEach(() => {
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  saved.clear();
  vi.restoreAllMocks();
});

describe("staging safety boundaries", () => {
  it.each(["staging", "unknown"] as const)(
    "does not register any of the four production cron jobs in %s",
    async (environment) => {
      if (environment === "staging") stagingEnvironment();
      else unknownEnvironment();
      vi.resetModules();
      const { default: crons } = await import("./crons");
      expect(Object.keys(crons.crons)).toEqual([]);
    },
  );

  it("retains the five cron registrations for the explicit verified production contract", async () => {
    productionEnvironment();
    vi.resetModules();
    const { default: crons } = await import("./crons");
    expect(Object.keys(crons.crons)).toEqual([
      "match-reminders-T-30min",
      "purge-expired-inbox-notifications",
      "auto-close-room-registration",
      "plp-web-community-invitation-noon-wib",
      "purge-old-logs",
    ]);
  });

  it("blocks direct community invitation automation and stale scheduled batches in staging", async () => {
    stagingEnvironment();
    const t = convexTest(schema, convexModules);
    const campaignId = await t.run((ctx) =>
      ctx.db.insert("notificationCampaigns", {
        type: "community_invite",
        title: "Synthetic staging invitation",
        notificationTitle: "Synthetic staging invitation",
        body: "Synthetic fixture only",
        status: "queued",
        recipientMode: "selected",
        selectedProfileIds: [],
        inviteUrl: "https://chat.whatsapp.com/SyntheticOnly",
        createdBy: "staging-safety-test",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        idempotencyKey: "staging-safety-retry",
        scheduledBatchToken: 7,
      }),
    );

    const noon = await t.mutation(anyApi.communityInviteCampaigns.runNoonInvitationJob, {});
    const retry = await t.mutation(anyApi.communityInviteCampaigns.processCampaignBatch, {
      campaignId,
      batchToken: 7,
    });
    const campaign = await t.run((ctx) => ctx.db.get(campaignId));
    const campaigns = await t.run((ctx) => ctx.db.query("notificationCampaigns").collect());

    expect(noon).toMatchObject({ skipped: true, reason: "environment_not_allowed" });
    expect(retry).toMatchObject({ skipped: true, reason: "environment_not_allowed" });
    expect(campaign?.status).toBe("queued");
    expect(campaigns).toHaveLength(1);
  });

  it("blocks direct execution of the reminder, purge, and registration-close cron handlers", async () => {
    stagingEnvironment();
    const t = convexTest(schema, convexModules);
    const expiredNotificationId = await t.run((ctx) =>
      ctx.db.insert("userNotifications", {
        recipientClerkUserId: "synthetic-expired-user",
        type: "system",
        title: "Synthetic expired notification",
        body: "Synthetic fixture only",
        priority: "normal",
        actionType: "open_inbox",
        createdAt: 1,
        expiresAt: 2,
      }),
    );

    const reminder = await t.action(anyApi.attendanceActions.sendMatchReminders, {});
    const purge = await t.mutation(anyApi.notifications._internalPurgeExpired, {});
    const autoClose = await t.mutation(anyApi.rooms.autoCloseRegistrations, {});

    expect(reminder).toMatchObject({ skipped: true, roomsProcessed: 0 });
    expect(purge).toMatchObject({ skipped: true, deletedNotifications: 0 });
    expect(autoClose).toMatchObject({ skipped: true, closed: 0 });
    await expect(t.run((ctx) => ctx.db.get(expiredNotificationId))).resolves.not.toBeNull();
  });

  it("does not schedule Web Push delivery jobs from staging notification writes", async () => {
    stagingEnvironment();
    const t = convexTest(schema, convexModules);
    await t.run(async (ctx) => {
      await ctx.db.insert("profiles", {
        clerkUserId: "staging-no-push-job",
        displayName: "Synthetic Member",
        whatsappName: "Synthetic Member",
        ingameNickname: "staging-no-push-job",
        mobileLegendId: "123456789",
        mainRole: "Mid",
        currentRank: "Mythic",
        province: "DKI Jakarta",
        cityOrRegency: "Jakarta Selatan",
        reasonToJoin: "Staging fixture",
        cultureConsent: true,
        memberStatus: "verified_member",
        submittedAt: Date.now(),
        participationStatus: "active",
        allowNotifications: true,
        calendarConnected: false,
        registrationMode: "solo",
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      const runAfter = vi.spyOn(ctx.scheduler, "runAfter");

      await createNotification(ctx, {
        recipientClerkUserId: "staging-no-push-job",
        type: "system",
        title: "Synthetic staging Inbox message",
        body: "Synthetic fixture only",
        priority: "normal",
        actionType: "open_inbox",
        dedupeKey: "staging-no-push-job",
      });

      expect(runAfter).not.toHaveBeenCalled();
    });
  });

  it("does not enqueue or lease Hermes events in staging", async () => {
    stagingEnvironment();
    const t = convexTest(schema, convexModules);
    await t.run(async (ctx) => {
      await ctx.db.insert("hermesFeatureFlags", {
        agentId: "plp-hermes",
        featureKey: "admin_bridge",
        enabled: true,
        updatedAt: Date.now(),
      });
      await ctx.db.insert("hermesOutboundEvents", {
        agentId: "plp-hermes",
        eventType: "join_claim_pending",
        category: "operations",
        dedupeKey: "synthetic-preexisting-event",
        target: "admin_group",
        status: "pending",
        payload: { displayName: "Synthetic", deepLink: "/admin/member-verification" },
        payloadVersion: 1,
        createdAt: Date.now(),
        availableAt: Date.now(),
        leasedAt: 0,
        leaseExpiresAt: 0,
        leaseToken: "",
        attemptCount: 0,
      });
    });

    const queued = await t.run((ctx) =>
      enqueueHermesOperationalEvent(ctx, {
        eventType: "join_claim_pending",
        dedupeKey: "synthetic-new-event",
        displayName: "Synthetic",
        deepLink: "/admin/member-verification",
      }),
    );
    const claimed = await t.mutation(anyApi.hermesOps._claimOutbound, {
      agentId: "plp-hermes",
      leaseToken: "synthetic-lease",
      limit: 10,
    });
    const rows = await t.run((ctx) => ctx.db.query("hermesOutboundEvents").collect());

    expect(queued).toMatchObject({
      created: false,
      status: "suppressed",
      reason: "environment_not_allowed",
    });
    expect(claimed).toEqual([]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe("pending");
  });

  it("blocks direct all-member announcement mutation in staging", async () => {
    stagingEnvironment();
    const t = convexTest(schema, convexModules);
    const adminToken = await t.run((ctx) =>
      createTestAdmin(ctx, "staging-announcement-admin", ["announcements"]),
    );

    await expect(
      t.mutation(anyApi.notifications._internalCreateAnnouncement, {
        adminToken,
        title: "Synthetic staging announcement",
        body: "Synthetic fixture only",
        idempotencyKey: "staging-announcement-block",
      }),
    ).rejects.toThrow(/disabled in this environment/i);
    await expect(t.run((ctx) => ctx.db.query("pushAnnouncements").collect())).resolves.toHaveLength(
      0,
    );
  });

  it("delivers admin announcements to the Inbox in production without enabling crons", async () => {
    // Actual production runtime: side effects verified, PLP_CRON_MODE unset.
    productionEnvironment();
    delete process.env.PLP_CRON_MODE;
    vi.resetModules();
    const { default: crons } = await import("./crons");
    expect(Object.keys(crons.crons)).toEqual([]);
    const t = convexTest(schema, convexModules);
    const adminToken = await t.run(async (ctx) => {
      for (const [clerkUserId, memberStatus] of [
        ["prod-qa-member", "verified_member"],
        ["prod-qa-rejected", "rejected"],
      ] as const) {
        await ctx.db.insert("profiles", {
          clerkUserId,
          displayName: "Synthetic Member",
          whatsappName: "Synthetic Member",
          ingameNickname: clerkUserId,
          mobileLegendId: "123456789",
          mainRole: "Mid",
          currentRank: "Mythic",
          province: "DKI Jakarta",
          cityOrRegency: "Jakarta Selatan",
          reasonToJoin: "Synthetic fixture",
          cultureConsent: true,
          memberStatus,
          submittedAt: Date.now(),
          participationStatus: "active",
          allowNotifications: true,
          calendarConnected: false,
          registrationMode: "solo",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      }
      return createTestAdmin(ctx, "prod-announcement-admin", ["announcements"]);
    });
    const send = () =>
      t.mutation(anyApi.notifications._internalCreateAnnouncement, {
        adminToken,
        title: "Synthetic announcement",
        body: "Synthetic fixture only",
        idempotencyKey: "prod-announcement-once",
      });

    await expect(send()).resolves.toMatchObject({ inboxCreated: 1 });
    await expect(send()).resolves.toMatchObject({ inboxCreated: 0 });
    const rows = await t.run((ctx) => ctx.db.query("userNotifications").collect());
    expect(rows.map((row) => row.recipientClerkUserId)).toEqual(["prod-qa-member"]);
  });

  it("blocks direct Google Sheets export before any provider request", async () => {
    stagingEnvironment();
    setEnvironment({
      GOOGLE_SHEETS_SPREADSHEET_ID: "synthetic-staging-sheet-id",
      GOOGLE_SERVICE_ACCOUNT_EMAIL: "staging@example.test",
      GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: "synthetic-only",
      GOOGLE_SERVICE_ACCOUNT_JSON: undefined,
    });
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue({} as never);
    const t = convexTest(schema, convexModules);
    const adminToken = await t.run((ctx) =>
      createTestAdmin(ctx, "staging-sheets-admin", ["backup"]),
    );

    await expect(
      t.action(anyApi.sheetsBackupActions.exportBackupToGoogleSheets, {
        backupType: "rooms",
        adminToken,
      }),
    ).rejects.toThrow(/disabled outside verified production/i);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(["staging", "unknown"] as const)(
    "blocks direct and retry Web Push execution in %s even when VAPID values exist",
    async (environment) => {
      if (environment === "staging") stagingEnvironment();
      else unknownEnvironment();
      const webpush = (await import("web-push")).default;
      const send = vi.spyOn(webpush, "sendNotification").mockResolvedValue({} as never);
      const t = convexTest(schema, convexModules);
      const notificationId = await t.run(async (ctx) => {
        await ctx.db.insert("profiles", {
          clerkUserId: "staging-push-user",
          displayName: "Synthetic Push User",
          whatsappName: "Synthetic Push User",
          ingameNickname: "staging-push-user",
          mobileLegendId: "123456789",
          mainRole: "Mid",
          currentRank: "Mythic",
          province: "DKI Jakarta",
          cityOrRegency: "Jakarta Selatan",
          reasonToJoin: "Staging fixture",
          cultureConsent: true,
          memberStatus: "verified_member",
          submittedAt: Date.now(),
          participationStatus: "active",
          allowNotifications: true,
          calendarConnected: false,
          registrationMode: "solo",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
        const id = await ctx.db.insert("userNotifications", {
          recipientClerkUserId: "staging-push-user",
          type: "room",
          title: "Synthetic retry",
          body: "Synthetic fixture only",
          priority: "normal",
          actionType: "open_inbox",
          sourceType: "staging-safety-test",
          sourceReference: "retry",
          dedupeKey: "staging-push-retry",
          createdAt: Date.now(),
          expiresAt: Date.now() + 60_000,
          pushDeliveryStatus: "queued",
        });
        await ctx.db.insert("pushSubscriptions", {
          clerkUserId: "staging-push-user",
          endpoint: "https://push.example.test/synthetic",
          p256dh: "synthetic-p256dh",
          auth: "synthetic-auth",
          isActive: true,
          subscribedAt: Date.now(),
          lastSeenAt: Date.now(),
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
        return id;
      });

      const result = await t.action(anyApi.notificationActions.deliverNotification, {
        notificationId,
      });

      expect(result).toEqual({ subscriptionsFound: 0, sent: 0, failed: 0 });
      expect(send).not.toHaveBeenCalled();
    },
  );

  it("requires a stage origin and rejects production aliases when normalizing announcement links", () => {
    stagingEnvironment();
    expect(resolveAnnouncementAction("/room/staging-qa").link).toBe("/room/staging-qa");
    expect(() => resolveAnnouncementAction("https://pakloginpak.web.id/room/staging-qa")).toThrow();

    setEnvironment({
      PLP_RUNTIME_ENVIRONMENT: "staging",
      PLP_EXPECTED_CONVEX_CLOUD_URL: "https://tournament-v2-staging.convex.cloud",
      PLP_EXPECTED_CONVEX_SITE_URL: "https://tournament-v2-staging.convex.site",
      CONVEX_CLOUD_URL: "https://tournament-v2-staging.convex.cloud",
      CONVEX_SITE_URL: "https://tournament-v2-staging.convex.site",
      APP_ORIGIN: undefined,
      PLP_EXPECTED_APP_ORIGIN: "https://teamsplitterplp-staging.vercel.app",
    });
    expect(() => resolveAnnouncementAction("/room/staging-qa")).toThrow(/APP_ORIGIN/i);
  });

  it("preserves production announcement route behavior after production bindings are verified", () => {
    productionEnvironment();
    expect(resolveAnnouncementAction("https://pakloginpak.web.id/room/production-qa").link).toBe(
      "/room/production-qa",
    );
  });
});
