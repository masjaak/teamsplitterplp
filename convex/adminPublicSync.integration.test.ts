import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { createTestSuperadmin } from "./test_admin_helpers";
import { convexModules } from "./test.setup";

const NOW = Date.parse("2026-08-30T00:00:00.000Z");
const ISSUER = "https://clerk.test";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedAdmin(t: ReturnType<typeof createTest>, token: string) {
  return t.run((ctx) =>
    createTestSuperadmin(ctx, token, { label: "Sync Audit Admin", now: NOW }),
  );
}

async function seedProfile(
  t: ReturnType<typeof createTest>,
  clerkUserId: string,
  memberStatus: "pending_review" | "needs_review" | "verified_member",
) {
  return t.run(async (ctx) => {
    return ctx.db.insert("profiles", {
      clerkUserId,
      displayName: "Sync Member",
      whatsappName: "081234567890",
      ingameNickname: "sync-nick",
      ingameNicknameDisplay: "Sync Nick",
      mobileLegendId: "123456789",
      mlbbId: "123456789",
      mlbbServerId: "8310",
      mainRole: "Mid",
      currentRank: "Mythic",
      province: "DKI Jakarta",
      cityOrRegency: "Jakarta",
      reasonToJoin: "Community",
      cultureConsent: true,
      communityRulesAcceptedAt: NOW,
      notificationConsentAt: NOW,
      maritalStatus: "married",
      eligibilityAttestedAt: NOW,
      hasChildren: true,
      discoverySource: "friend",
      whatsappReconciliationState: "VERIFIED",
      whatsappMembershipProofAt: Date.now(),
      whatsappMembershipProofSource: "hermes_group_presence",
      whatsappMembershipProofGroupId: "120363404273588697@g.us",
      memberStatus,
      submittedAt: NOW,
      participationStatus: "active",
      allowNotifications: true,
      calendarConnected: false,
      registrationMode: "solo",
      createdAt: NOW,
      updatedAt: NOW,
    });
  });
}

async function storeImage(t: ReturnType<typeof createTest>, value: string) {
  return t.run((ctx) => ctx.storage.store(new Blob([value], { type: "image/png" })));
}

describe("Admin → public synchronization harness", () => {
  it.each([
    ["approve", "pending_review", "verified_member"],
    ["needs review", "pending_review", "needs_review"],
    ["restore pending", "needs_review", "pending_review"],
    ["reject", "pending_review", "rejected"],
    ["ban", "pending_review", "banned"],
  ] as const)("projects the Admin %s transition to the member profile", async (_, before, after) => {
    const t = createTest();
    const adminToken = await seedAdmin(t, `sync-member-${after}`);
    const clerkUserId = `sync-member-${after}`;
    const profileId = await seedProfile(t, clerkUserId, before);
    const member = t.withIdentity({ subject: clerkUserId, issuer: ISSUER });

    const beforePublic = await member.query(anyApi.profiles.getMyProfile, {
      clerkUserId: "client-spoof",
    });
    expect(beforePublic).toMatchObject({ _id: profileId, memberStatus: before });

    const mutationByResult = {
      verified_member: anyApi.profiles.approveMemberVerificationProfile,
      needs_review: anyApi.profiles.markMemberVerificationNeedsReview,
      pending_review: anyApi.profiles.restoreMemberVerificationPending,
      rejected: anyApi.profiles.rejectMemberVerificationProfile,
      banned: anyApi.profiles.banMemberVerificationProfile,
    } as const;
    await t.mutation(mutationByResult[after], { adminToken, profileId });

    await expect(
      member.query(anyApi.profiles.getMyProfile, { clerkUserId: "client-spoof" }),
    ).resolves.toMatchObject({ _id: profileId, memberStatus: after });
  });

  it("projects Admin landing asset replacement into the public asset query", async () => {
    const t = createTest();
    const adminToken = await seedAdmin(t, "sync-landing-token");
    const firstImage = await storeImage(t, "landing-v1");
    const secondImage = await storeImage(t, "landing-v2");

    const base = {
      adminToken,
      slotKey: "hero_visual",
      description: "Sync fixture asset",
      altText: "Sync fixture hero",
      isActive: true,
    } as const;
    await t.mutation(anyApi.landingAssets.upsert, {
      ...base,
      label: "Sync Hero V1",
      caption: "Version one",
      storageId: firstImage,
    });
    const first = (await t.query(api.landingAssets.listPublic, {})).find(
      (asset) => asset.slotKey === "hero_visual",
    );
    expect(first).toMatchObject({
      label: "Sync Hero V1",
      altText: "Sync fixture hero",
      caption: "Version one",
      active: true,
      imageUrl: expect.any(String),
    });

    await t.mutation(anyApi.landingAssets.upsert, {
      ...base,
      label: "Sync Hero V2",
      caption: "Version two",
      storageId: secondImage,
    });
    const second = (await t.query(api.landingAssets.listPublic, {})).find(
      (asset) => asset.slotKey === "hero_visual",
    );
    expect(second).toMatchObject({ label: "Sync Hero V2", caption: "Version two" });
    expect(second?.imageUrl).toEqual(expect.any(String));
    expect(second?.imageUrl).not.toBe(first?.imageUrl);
  });

  it("projects the managed Admin Merch catalog, image, variant, and orderability state", async () => {
    const t = createTest();
    const adminToken = await seedAdmin(t, "sync-merch-token");
    const created = await t.mutation(anyApi.merch.createProduct, {
      adminToken,
      name: "Sync Jersey",
      slug: "sync-jersey",
      category: "apparel",
      status: "available",
      shortDescription: "Initial sync product",
      priceAmount: 175000,
      priceLabel: "Rp175.000",
      sizeLabels: ["L"],
      isVisible: false,
      isFeatured: false,
    });
    const cover = await storeImage(t, "merch-cover");

    await t.mutation(anyApi.merch.attachImage, {
      adminToken,
      productId: created._id,
      storageId: cover,
      role: "cover",
      alt: "Sync jersey cover",
    });
    await t.mutation(anyApi.merch.setVisibility, {
      adminToken,
      id: created._id,
      isVisible: true,
    });
    await t.mutation(anyApi.merch.setShowOnLanding, {
      adminToken,
      id: created._id,
      showOnLanding: true,
    });
    const variant = await t.mutation(anyApi.merchVariants.createVariant, {
      adminToken,
      productId: created._id,
      sku: "SYNC-JERSEY-L",
      name: "Size L",
      sizeLabel: "L",
      colorLabel: "Black",
      priceAmount: 180000,
      isActive: true,
    });
    await t.mutation(anyApi.merch.activateManagedCatalog, { adminToken });
    await t.mutation(anyApi.merch.setProductOrderable, {
      adminToken,
      id: created._id,
      isOrderable: true,
    });

    const before = await t.query(api.merch.listPublic, {});
    expect(before).toHaveLength(1);
    expect(before[0]).toMatchObject({
      slug: "sync-jersey",
      name: "Sync Jersey",
      priceAmount: 175000,
      isOrderable: true,
      images: [expect.objectContaining({ alt: "Sync jersey cover", url: expect.any(String) })],
      variants: [expect.objectContaining({ name: "Size L", resolvedPrice: 180000 })],
    });

    await t.mutation(anyApi.merch.updateProduct, {
      adminToken,
      id: created._id,
      name: "Admin Updated Jersey",
      priceAmount: 225000,
      priceLabel: "Rp225.000",
      shortDescription: "Updated sync product",
    });
    await t.mutation(anyApi.merchVariants.updateVariant, {
      adminToken,
      id: variant._id,
      priceAmount: 230000,
    });

    await expect(t.query(api.merch.listPublic, {})).resolves.toMatchObject([
      expect.objectContaining({
        name: "Admin Updated Jersey",
        priceAmount: 225000,
        shortDescription: "Updated sync product",
        variants: [expect.objectContaining({ resolvedPrice: 230000 })],
      }),
    ]);
  });

  it("projects Admin community settings and hero image into the public Home query", async () => {
    const t = createTest();
    const adminToken = await seedAdmin(t, "sync-community-token");
    const heroImage = await storeImage(t, "community-hero");

    await t.mutation(anyApi.community.upsertCommunitySettings, {
      adminToken,
      introText: "Admin-controlled sync intro",
      sosmedLinks: [
        { platform: "discord", username: "sync", url: "https://discord.test/sync" },
      ],
      adminWhatsappNumber: "+628123456789",
      championTeamName: "Sync Champions",
      championCaption: "Admin-controlled champion copy",
    });
    await t.mutation(anyApi.community.setHeroImage, {
      adminToken,
      storageId: heroImage,
    });

    await expect(t.query(api.community.getCommunitySettings, {})).resolves.toMatchObject({
      introText: "Admin-controlled sync intro",
      sosmedLinks: [{ platform: "discord", username: "sync" }],
      adminWhatsappNumber: "+628123456789",
      championTeamName: "Sync Champions",
      championCaption: "Admin-controlled champion copy",
      heroImageUrl: expect.any(String),
    });
  });

  it("projects an Admin announcement action into the public Home announcement query", async () => {
    const t = createTest();
    const adminToken = await seedAdmin(t, "sync-announcement-token");

    await t.action(anyApi.pushActions.sendPushToAllMembers, {
      adminToken,
      title: "Sync announcement",
      body: "Admin-controlled announcement body",
      link: "/home",
      idempotencyKey: "sync-announcement-fixture",
    });

    await expect(t.query(api.push.listLatestAnnouncements, { limit: 1 })).resolves.toMatchObject([
      expect.objectContaining({
        title: "Sync announcement",
        body: "Admin-controlled announcement body",
        link: "/home",
      }),
    ]);
  });

  it("projects an Admin Member Database edit into the member directory query", async () => {
    const t = createTest();
    const adminToken = await seedAdmin(t, "sync-database-token");
    const profileId = await seedProfile(t, "sync-directory-owner", "verified_member");
    const importId = await t.mutation(anyApi.memberDatabase.createMemberImport, {
      adminToken,
      fileName: "sync-fixture.csv",
      source: "manual",
      rowCount: 1,
    });

    await t.mutation(anyApi.memberDatabase.addMemberImportRows, {
      adminToken,
      importId,
      rows: [
        {
          rowNumber: 1,
          displayName: "Original Directory Name",
          plpUsername: "sync-directory",
          mlbbNickname: "Sync Nick",
          mlbbId: "sync-mlbb",
          role: "Mid",
          rank: "Mythic",
          city: "Jakarta",
          province: "DKI Jakarta",
          status: "unclaimed",
          rawRow: JSON.stringify({ profileId: String(profileId) }),
          normalizedSearchText: "original directory name sync directory sync nick jakarta dki jakarta",
        },
      ],
    });
    await t.mutation(anyApi.memberDatabase.finalizeMemberImport, {
      adminToken,
      importId,
      importedCount: 1,
      duplicateCount: 0,
      needsReviewCount: 0,
      invalidCount: 0,
    });
    const rowId = await t.run(async (ctx) => {
      const rows = await ctx.db.query("memberDatabaseRows").collect();
      return rows[0]!._id;
    });

    await t.mutation(anyApi.memberDatabaseAdmin.updateMemberDatabaseRow, {
      adminToken,
      rowId,
      patch: { displayName: "Updated Directory Name", status: "claimed" },
    });

    const member = t.withIdentity({ subject: "sync-directory-owner", issuer: ISSUER });
    await expect(
      member.query(api.memberDirectory.searchSafeMemberDatabaseRows, {
        search: "updated directory",
      }),
    ).resolves.toMatchObject({
      total: 1,
      rows: [expect.objectContaining({ displayName: "Updated Directory Name", status: "claimed" })],
    });
  });

  it("projects an Admin Room edit into the public room query", async () => {
    const t = createTest();
    const adminToken = await seedAdmin(t, "sync-room-token-1");
    const room = await t.mutation(anyApi.rooms.createRoom, {
      adminToken,
      customRoomCode: "sync-room",
      title: "Initial Sync Room",
      matchTime: "21:00",
      registrationDeadline: "20:30",
      maxPlayers: 10,
      closedMessage: "Sync room closed",
      matchAt: new Date(NOW + 60 * 60 * 1000).toISOString(),
      registrationDeadlineAt: new Date(NOW + 30 * 60 * 1000).toISOString(),
      timezoneLabel: "WIB",
    });

    await t.mutation(anyApi.rooms.updateRoom, {
      adminToken,
      id: room.id,
      patch: { title: "Admin Updated Room", status: "Closed", teamJoinEnabled: false },
    });

    await expect(t.query(api.rooms.getRoomByCode, { roomCode: room.roomCode })).resolves.toMatchObject({
      roomCode: "sync-room",
      title: "Admin Updated Room",
      status: "Closed",
      teamJoinEnabledEffective: false,
    });
  });
});
