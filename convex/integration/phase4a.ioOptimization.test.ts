import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { createTestSuperadmin } from "../test_admin_helpers";
import { convexModules } from "../test.setup";

const ADMIN_TOKEN = "phase4a-admin-token-long-enough";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedAdmin(t: ReturnType<typeof createTest>) {
  await t.run(async (ctx) => {
    const now = Date.now();
    await createTestSuperadmin(ctx, ADMIN_TOKEN, { label: "Phase 4A", now });
  });
}

async function seedMemberRows(t: ReturnType<typeof createTest>, count: number) {
  await t.run(async (ctx) => {
    const now = Date.now();
    const importId = await ctx.db.insert("memberImports", {
      fileName: "phase4a.csv",
      uploadedAt: now,
      rowCount: count,
      status: "imported",
      source: "csv",
      createdAt: now,
      updatedAt: now,
    });
    for (let index = 0; index < count; index += 1) {
      const name = index === count - 1 ? "Needle Member" : `Member ${index}`;
      await ctx.db.insert("memberDatabaseRows", {
        importId,
        rowNumber: index + 1,
        displayName: name,
        mlbbNickname: `player-${index}`,
        status: index % 2 === 0 ? "claimed" : "unclaimed",
        rawRow: JSON.stringify({ name, oversized: "x".repeat(2_000) }),
        normalizedSearchText: `${name} player-${index}`.toLowerCase(),
        createdAt: now + index,
        updatedAt: now + index,
      });
    }
  });
}

async function seedProfiles(t: ReturnType<typeof createTest>, count: number) {
  await t.run(async (ctx) => {
    const now = Date.now();
    for (let index = 0; index < count; index += 1) {
      await ctx.db.insert("profiles", {
        clerkUserId: `private-clerk-${index}`,
        displayName: `Verified ${index}`,
        whatsappName: `Verified ${index}`,
        ingameNickname: `verified-${index}`,
        mobileLegendId: `${100000000 + index}`,
        mainRole: "Mid",
        currentRank: "Mythic",
        memberStatus: "verified_member",
        participationStatus: "active",
        allowNotifications: true,
        calendarConnected: false,
        registrationMode: "solo",
        createdAt: now + index,
        updatedAt: now + index,
      });
    }
  });
}

describe("Phase 4A bounded admin reads", () => {
  it("paginates the member database and excludes rawRow from the visible projection", async () => {
    const t = createTest();
    await seedAdmin(t);
    await seedMemberRows(t, 60);

    const first = await t.query(api.memberDatabase.listMemberDatabaseRows, {
      adminToken: ADMIN_TOKEN,
      paginationOpts: { numItems: 25, cursor: null },
    });
    expect(first.page).toHaveLength(25);
    expect(first.isDone).toBe(false);
    expect(first.page[0]).not.toHaveProperty("rawRow");

    const second = await t.query(api.memberDatabase.listMemberDatabaseRows, {
      adminToken: ADMIN_TOKEN,
      paginationOpts: { numItems: 25, cursor: first.continueCursor },
    });
    expect(second.page).toHaveLength(25);
    expect(new Set([...first.page, ...second.page].map((row) => String(row._id))).size).toBe(50);
  });

  it("applies member search server-side within the paginated contract", async () => {
    const t = createTest();
    await seedAdmin(t);
    await seedMemberRows(t, 60);
    const result = await t.query(api.memberDatabase.listMemberDatabaseRows, {
      adminToken: ADMIN_TOKEN,
      search: "needle",
      paginationOpts: { numItems: 25, cursor: null },
    });
    expect(result.page).toHaveLength(1);
    expect(result.page[0].displayName).toBe("Needle Member");
  });

  it("loads one bounded Member Verification section without raw Clerk ids", async () => {
    const t = createTest();
    await seedAdmin(t);
    await seedProfiles(t, 60);
    const result = await t.query(api.profiles.listMemberVerificationProfiles, {
      adminToken: ADMIN_TOKEN,
      section: "verified",
      pageSize: 25,
    });
    expect(result.rows).toHaveLength(25);
    expect(result.isDone).toBe(false);
    expect(JSON.stringify(result.rows)).not.toContain("private-clerk-");
    const second = await t.query(api.profiles.listMemberVerificationProfiles, {
      adminToken: ADMIN_TOKEN,
      section: "verified",
      pageSize: 25,
      cursor: result.nextCursor ?? undefined,
    });
    const third = await t.query(api.profiles.listMemberVerificationProfiles, {
      adminToken: ADMIN_TOKEN,
      section: "verified",
      pageSize: 25,
      cursor: second.nextCursor ?? undefined,
    });
    expect(second).toMatchObject({ rows: expect.any(Array), hasMore: true, totalMatched: 60 });
    expect(third).toMatchObject({ hasMore: false, nextCursor: null, totalMatched: 60 });
    expect(
      new Set([...result.rows, ...second.rows, ...third.rows].map((row) => String(row.profileId)))
        .size,
    ).toBe(60);
  });

  it("returns a stable, bucket-scoped search page for normalized MLBB IDs", async () => {
    const t = createTest();
    await seedAdmin(t);
    await t.run(async (ctx) => {
      const now = Date.now();
      const daddyProfileId = await ctx.db.insert("profiles", {
        clerkUserId: "private-daddy",
        displayName: "Daddy Display",
        whatsappName: "Daddy WA",
        ingameNickname: "Daddy",
        mobileLegendId: "00123-456 (789)",
        mainRole: "Mid",
        currentRank: "Mythic",
        memberStatus: "verified_member",
        plpUsername: "legacy-daddy",
        participationStatus: "active",
        allowNotifications: true,
        calendarConnected: false,
        registrationMode: "solo",
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert("signedUsers", {
        clerkUserId: "private-daddy",
        username: "current-daddy",
        profileId: daddyProfileId,
        createdAt: now,
        updatedAt: now,
        lastSeenAt: now,
        appLastOpenedAt: now,
      });
      await ctx.db.insert("profiles", {
        clerkUserId: "private-other-bucket",
        displayName: "Daddy Other Bucket",
        whatsappName: "Other WA",
        ingameNickname: "Daddy",
        mobileLegendId: "00123456789",
        mainRole: "Mid",
        currentRank: "Mythic",
        memberStatus: "needs_review",
        participationStatus: "active",
        allowNotifications: true,
        calendarConnected: false,
        registrationMode: "solo",
        createdAt: now + 1,
        updatedAt: now + 1,
      });
    });

    const idResult = await t.query(api.profiles.listMemberVerificationProfiles, {
      adminToken: ADMIN_TOKEN,
      section: "verified",
      search: "00123 456-789",
      pageSize: 25,
    });
    expect(idResult).toMatchObject({
      nextCursor: null,
      hasMore: false,
      isDone: true,
      capped: false,
      totalMatched: 1,
    });
    expect(idResult.rows).toHaveLength(1);
    expect(idResult.rows[0]?.displayName).toBe("Daddy Display");

    const nicknameResult = await t.query(api.profiles.listMemberVerificationProfiles, {
      adminToken: ADMIN_TOKEN,
      section: "verified",
      search: "daddy",
      pageSize: 25,
    });
    expect(nicknameResult.rows.map((row) => row.displayName)).toEqual(["Daddy Display"]);

    for (const username of ["@current-daddy", "legacy-daddy"]) {
      const usernameResult = await t.query(api.profiles.listMemberVerificationProfiles, {
        adminToken: ADMIN_TOKEN,
        section: "verified",
        search: username,
        pageSize: 25,
      });
      expect(usernameResult.rows.map((row) => row.displayName)).toEqual(["Daddy Display"]);
    }

    const emptyResult = await t.query(api.profiles.listMemberVerificationProfiles, {
      adminToken: ADMIN_TOKEN,
      section: "verified",
      search: "guaranteed-missing",
      pageSize: 25,
    });
    expect(emptyResult).toMatchObject({
      rows: [],
      nextCursor: null,
      hasMore: false,
      isDone: true,
      capped: false,
      totalMatched: 0,
    });
  });

  it("handles malformed search cursors with a stable empty page", async () => {
    const t = createTest();
    await seedAdmin(t);
    await seedProfiles(t, 1);

    await expect(
      t.query(api.profiles.listMemberVerificationProfiles, {
        adminToken: ADMIN_TOKEN,
        section: "verified",
        search: "verified",
        cursor: "search:not-a-number",
        pageSize: 25,
      }),
    ).resolves.toMatchObject({
      rows: [],
      nextCursor: null,
      hasMore: false,
      isDone: true,
      capped: false,
      totalMatched: 0,
    });
  });

  it("keeps verification bucket counts separately authorized", async () => {
    const t = createTest();
    await seedProfiles(t, 3);
    await expect(
      t.query(api.profiles.getMemberVerificationCounts, { adminToken: "" }),
    ).rejects.toThrow("Akses admin ditolak.");
    await seedAdmin(t);
    await expect(
      t.query(api.profiles.getMemberVerificationCounts, { adminToken: ADMIN_TOKEN }),
    ).resolves.toMatchObject({ verified: 3 });
  });

  it("rejects invalid admin sessions for the active bucket query", async () => {
    const t = createTest();
    await seedProfiles(t, 1);
    await expect(
      t.query(api.profiles.listMemberVerificationProfiles, {
        adminToken: "signed-in-but-not-admin",
        section: "verified",
        pageSize: 25,
      }),
    ).rejects.toThrow("Akses admin ditolak.");
  });

  it("keeps count and first-page rows identical for canonical legacy classification", async () => {
    const t = createTest();
    await seedAdmin(t);
    await t.run(async (ctx) => {
      const now = Date.now();
      for (let index = 0; index < 7; index += 1) {
        await ctx.db.insert("profiles", {
          clerkUserId: `legacy-${index}`,
          displayName: `Legacy ${index}`,
          whatsappName: `Legacy ${index}`,
          ingameNickname: `legacy-${index}`,
          mobileLegendId: `000${index}`,
          mainRole: "Mid",
          currentRank: "Mythic",
          participationStatus: "active",
          allowNotifications: true,
          calendarConnected: false,
          registrationMode: "solo",
          createdAt: now + index,
          updatedAt: now + index,
        });
      }
    });
    const counts = await t.query(api.profiles.getMemberVerificationCounts, {
      adminToken: ADMIN_TOKEN,
    });
    const page = await t.query(api.profiles.listMemberVerificationProfiles, {
      adminToken: ADMIN_TOKEN,
      section: "update",
      pageSize: 25,
    });
    expect(counts.needsUpdate).toBe(7);
    expect(page).toMatchObject({ totalMatched: counts.needsUpdate, hasMore: false });
    expect(page.rows).toHaveLength(counts.needsUpdate);
  });

  it("paginates only the ranked matching search stream with stable ordering", async () => {
    const t = createTest();
    await seedAdmin(t);
    await t.run(async (ctx) => {
      const now = Date.now();
      for (let index = 0; index < 30; index += 1) {
        await ctx.db.insert("profiles", {
          clerkUserId: `matching-${index}`,
          displayName: `Searchable Member ${index}`,
          whatsappName: `Searchable ${index}`,
          ingameNickname: `matching-${index}`,
          mobileLegendId: `400${index}`,
          mainRole: "Mid",
          currentRank: "Mythic",
          memberStatus: "verified_member",
          participationStatus: "active",
          allowNotifications: true,
          calendarConnected: false,
          registrationMode: "solo",
          createdAt: now + index,
          updatedAt: now + index,
        });
        await ctx.db.insert("profiles", {
          clerkUserId: `unrelated-${index}`,
          displayName: `Unrelated Member ${index}`,
          whatsappName: `Unrelated ${index}`,
          ingameNickname: `unrelated-${index}`,
          mobileLegendId: `500${index}`,
          mainRole: "Mid",
          currentRank: "Mythic",
          memberStatus: "verified_member",
          participationStatus: "active",
          allowNotifications: true,
          calendarConnected: false,
          registrationMode: "solo",
          createdAt: now + 100 + index,
          updatedAt: now + 100 + index,
        });
      }
    });
    const first = await t.query(api.profiles.listMemberVerificationProfiles, {
      adminToken: ADMIN_TOKEN,
      section: "verified",
      search: "searchable",
      pageSize: 25,
    });
    const second = await t.query(api.profiles.listMemberVerificationProfiles, {
      adminToken: ADMIN_TOKEN,
      section: "verified",
      search: "searchable",
      pageSize: 25,
      cursor: first.nextCursor ?? undefined,
    });
    expect(first).toMatchObject({ hasMore: true, totalMatched: 30 });
    expect(second).toMatchObject({ hasMore: false, nextCursor: null, totalMatched: 30 });
    expect([...first.rows, ...second.rows]).toHaveLength(30);
    expect(
      [...first.rows, ...second.rows].every((row) => row.displayName?.startsWith("Searchable")),
    ).toBe(true);
    const repeated = await t.query(api.profiles.listMemberVerificationProfiles, {
      adminToken: ADMIN_TOKEN,
      section: "verified",
      search: "searchable",
      pageSize: 25,
    });
    expect(repeated.rows.map((row) => row.profileId)).toEqual(
      first.rows.map((row) => row.profileId),
    );
  });

  it("paginates internally to avoid returning empty pages when matching records exist further down", async () => {
    const t = createTest();
    await seedAdmin(t);

    await t.run(async (ctx) => {
      const now = Date.now();

      // 15 verified (oldest)
      for (let i = 0; i < 15; i++) {
        await ctx.db.insert("profiles", {
          clerkUserId: `clerk-old-${i}`,
          displayName: `Old Verified ${i}`,
          whatsappName: `Old Verified ${i}`,
          ingameNickname: `oldverified-${i}`,
          mobileLegendId: `${100000000 + i}`,
          mainRole: "Mid",
          currentRank: "Mythic",
          memberStatus: "verified_member",
          participationStatus: "active",
          allowNotifications: true,
          calendarConnected: false,
          registrationMode: "solo",
          createdAt: now + i,
          updatedAt: now + i,
        });
      }

      // 5 needs_update (middle) - missing whatsappName is classified as needs_update
      for (let i = 0; i < 5; i++) {
        await ctx.db.insert("profiles", {
          clerkUserId: `clerk-update-${i}`,
          displayName: `Needs Update ${i}`,
          whatsappName: "", // empty WA name forces needs_update
          ingameNickname: `update-${i}`,
          mobileLegendId: `${200000000 + i}`,
          mainRole: "Mid",
          currentRank: "Mythic",
          participationStatus: "active",
          allowNotifications: true,
          calendarConnected: false,
          registrationMode: "solo",
          createdAt: now + 50 + i,
          updatedAt: now + 50 + i,
        });
      }

      // More than the old raw scan limit: matching rows must still reach page one.
      for (let i = 0; i < 175; i++) {
        await ctx.db.insert("profiles", {
          clerkUserId: `clerk-new-${i}`,
          displayName: `New Verified ${i}`,
          whatsappName: `New Verified ${i}`,
          ingameNickname: `newverified-${i}`,
          mobileLegendId: `${300000000 + i}`,
          mainRole: "Mid",
          currentRank: "Mythic",
          memberStatus: "verified_member",
          participationStatus: "active",
          allowNotifications: true,
          calendarConnected: false,
          registrationMode: "solo",
          createdAt: now + 100 + i,
          updatedAt: now + 100 + i,
        });
      }
    });

    const result = await t.query(api.profiles.listMemberVerificationProfiles, {
      adminToken: ADMIN_TOKEN,
      section: "update",
      pageSize: 10,
    });

    expect(result.rows).toHaveLength(5);
    expect(result.rows[0].displayName).toContain("Needs Update");
    expect(result).toMatchObject({ hasMore: false, nextCursor: null, totalMatched: 5 });
  });

  it("keys matching cursors to the selected bucket and normalized search", async () => {
    const t = createTest();
    await seedAdmin(t);
    await seedProfiles(t, 60);
    const first = await t.query(api.profiles.listMemberVerificationProfiles, {
      adminToken: ADMIN_TOKEN,
      section: "verified",
      pageSize: 25,
    });
    expect(first).toMatchObject({ hasMore: true, totalMatched: 60 });
    expect(first.nextCursor).toBeTypeOf("string");
    await expect(
      t.query(api.profiles.listMemberVerificationProfiles, {
        adminToken: ADMIN_TOKEN,
        section: "needs",
        cursor: first.nextCursor ?? undefined,
        pageSize: 25,
      }),
    ).resolves.toMatchObject({ rows: [], nextCursor: null, hasMore: false, totalMatched: 0 });
  });
});

describe("Phase 4A analytics idempotency", () => {
  it("stores one event for a stable event id", async () => {
    const t = createTest();
    const args = {
      eventType: "landing_view" as const,
      path: "/",
      anonymousSessionId: "session-one",
      eventId: "landing_view:session-one:/",
    };
    await t.mutation(api.analytics.recordEvent, args);
    await t.mutation(api.analytics.recordEvent, args);
    const rows = await t.run((ctx) => ctx.db.query("analyticsEvents").collect());
    expect(rows).toHaveLength(1);
  });

  it("reports missing historical counters explicitly instead of fabricating zero totals", async () => {
    const t = createTest();
    await seedAdmin(t);
    const result = await t.query(api.communityStats.getAdminAnalyticsStats, {
      adminToken: ADMIN_TOKEN,
    });
    expect(result.complete).toBe(false);
    expect(result.landingViews.total).toBeNull();
    expect(result.appOpens.total).toBeNull();
  });
});

describe("Phase 4A public feeds", () => {
  it("returns the complete review feed while bounding tournament cards", async () => {
    const t = createTest();
    await t.run(async (ctx) => {
      const now = Date.now();
      for (let index = 0; index < 25; index += 1) {
        await ctx.db.insert("profiles", {
          clerkUserId: `reviewer-${index}`,
          whatsappName: `Reviewer ${index}`,
          ingameNickname: `reviewer-${index}`,
          mobileLegendId: `${200000000 + index}`,
          mainRole: "Mid",
          currentRank: "Mythic",
          participationStatus: "active",
          allowNotifications: true,
          calendarConnected: false,
          registrationMode: "solo",
          createdAt: now,
          updatedAt: now,
        });
        await ctx.db.insert("publicReviews", {
          clerkUserId: `reviewer-${index}`,
          displayName: `Reviewer ${index}`,
          roleLabel: "Member PLP",
          reviewText: `Review aman ${index}`,
          consentPublic: true,
          status: "approved",
          isVisible: true,
          createdAt: now + index,
          updatedAt: now + index,
          approvedAt: now + index,
        });
        await ctx.db.insert("rooms", {
          roomCode: `public-room-${index}`,
          title: `Public Room ${index}`,
          status: "Finished",
          matchTime: "21.00",
          registrationDeadline: "20.30",
          maxPlayers: 10,
          closedMessage: "Closed",
          createdAt: now + index,
          updatedAt: now + index,
        });
      }
      for (const [index, status] of (["pending", "rejected"] as const).entries()) {
        await ctx.db.insert("publicReviews", {
          clerkUserId: `non-public-reviewer-${index}`,
          displayName: `Non-public reviewer ${index}`,
          roleLabel: "Member PLP",
          reviewText: `Review moderasi ${index}`,
          consentPublic: true,
          status,
          isVisible: true,
          createdAt: now + 100 + index,
          updatedAt: now + 100 + index,
        });
      }
    });

    await expect(t.query(api.publicReviews.listApproved, {})).resolves.toHaveLength(25);
    await expect(t.query(api.publicContent.publicTournamentList, {})).resolves.toHaveLength(12);
  });
});
