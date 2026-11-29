import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "../schema";
import { convexModules } from "../test.setup";
import { createTestAdmin } from "../test_admin_helpers";

// Admin announcement → member Inbox.
// Recipient states: eligible + one profile per clerkUserId → Inbox row;
// ineligible (rejected/blocked/inactive) → no row; ambiguous owner (two profiles share a
// clerkUserId) → skipped, and must never abort delivery to everyone else.
function createTest() {
  return convexTest(schema, convexModules);
}

async function seedProfile(
  t: ReturnType<typeof createTest>,
  clerkUserId: string,
  memberStatus: "verified_member" | "rejected",
) {
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("profiles", {
      clerkUserId,
      displayName: clerkUserId,
      whatsappName: clerkUserId,
      ingameNickname: clerkUserId,
      mobileLegendId: "123456789",
      mainRole: "Mid",
      currentRank: "Mythic",
      province: "DKI Jakarta",
      cityOrRegency: "Jakarta Selatan",
      reasonToJoin: "Synthetic fixture",
      cultureConsent: true,
      memberStatus,
      submittedAt: now,
      participationStatus: "active",
      allowNotifications: true,
      calendarConnected: false,
      registrationMode: "solo",
      createdAt: now,
      updatedAt: now,
    });
  });
}

describe("admin announcement delivery to member Inbox", () => {
  it("delivers to eligible members even when another member has a duplicate profile", async () => {
    const t = createTest();
    await seedProfile(t, "member-a", "verified_member");
    await seedProfile(t, "member-b", "verified_member");
    await seedProfile(t, "member-rejected", "rejected");
    await seedProfile(t, "member-dup", "verified_member");
    await seedProfile(t, "member-dup", "verified_member");
    const adminToken = await t.run((ctx) =>
      createTestAdmin(ctx, "announcement-delivery-admin", ["announcements"]),
    );
    const input = {
      adminToken,
      title: "Jadwal turnamen",
      body: "Pendaftaran dibuka malam ini.",
      idempotencyKey: "announcement-delivery-1",
    };

    const first = await t.mutation(anyApi.notifications._internalCreateAnnouncement, input);
    const retry = await t.mutation(anyApi.notifications._internalCreateAnnouncement, input);

    expect(first).toMatchObject({ recipientCount: 2, inboxCreated: 2 });
    expect(retry).toMatchObject({ inboxCreated: 0 });
    const rows = await t.run((ctx) => ctx.db.query("userNotifications").collect());
    expect(rows.map((row) => row.recipientClerkUserId).sort()).toEqual(["member-a", "member-b"]);

    // Target reads it through the member Inbox query; non-target sees nothing.
    const inboxA = await t
      .withIdentity({ subject: "member-a", issuer: "https://clerk.test" })
      .query(anyApi.notifications.listMine, {});
    expect(inboxA.page.map((row: { title: string }) => row.title)).toEqual(["Jadwal turnamen"]);
    await expect(
      t
        .withIdentity({ subject: "member-rejected", issuer: "https://clerk.test" })
        .query(anyApi.notifications.listMine, {}),
    ).rejects.toThrow("Akses Inbox belum tersedia.");
  });
});
