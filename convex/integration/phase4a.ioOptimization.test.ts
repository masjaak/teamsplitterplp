import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { convexModules } from "../test.setup";

const ADMIN_TOKEN = "phase4a-admin-token-long-enough";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedAdmin(t: ReturnType<typeof createTest>) {
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("adminSessions", {
      token: ADMIN_TOKEN,
      expiresAt: now + 60_000,
      createdAt: now,
      label: "Phase 4A",
    });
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
  });

  it("returns a stable, bucket-scoped search page for normalized MLBB IDs", async () => {
    const t = createTest();
    await seedAdmin(t);
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("profiles", {
        clerkUserId: "private-daddy",
        displayName: "Daddy Display",
        whatsappName: "Daddy WA",
        ingameNickname: "Daddy",
        mobileLegendId: "00123-456 (789)",
        mainRole: "Mid",
        currentRank: "Mythic",
        memberStatus: "verified_member",
        participationStatus: "active",
        allowNotifications: true,
        calendarConnected: false,
        registrationMode: "solo",
        createdAt: now,
        updatedAt: now,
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
    expect(idResult).toMatchObject({ nextCursor: null, isDone: true, capped: false });
    expect(idResult.rows).toHaveLength(1);
    expect(idResult.rows[0]?.displayName).toBe("Daddy Display");

    const nicknameResult = await t.query(api.profiles.listMemberVerificationProfiles, {
      adminToken: ADMIN_TOKEN,
      section: "verified",
      search: "daddy",
      pageSize: 25,
    });
    expect(nicknameResult.rows.map((row) => row.displayName)).toEqual(["Daddy Display"]);

    const emptyResult = await t.query(api.profiles.listMemberVerificationProfiles, {
      adminToken: ADMIN_TOKEN,
      section: "verified",
      search: "guaranteed-missing",
      pageSize: 25,
    });
    expect(emptyResult).toMatchObject({ rows: [], nextCursor: null, isDone: true, capped: false });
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
    ).resolves.toMatchObject({ rows: [], nextCursor: null, isDone: true, capped: false });
  });

  it("keeps verification bucket counts separately authorized", async () => {
    const t = createTest();
    await seedProfiles(t, 3);
    await expect(t.query(api.profiles.getMemberVerificationCounts, { adminToken: "" })).rejects.toThrow(
      "Akses admin ditolak.",
    );
    await seedAdmin(t);
    await expect(
      t.query(api.profiles.getMemberVerificationCounts, { adminToken: ADMIN_TOKEN }),
    ).resolves.toMatchObject({ verified: 3 });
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

      // 15 verified (newest)
      for (let i = 0; i < 15; i++) {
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

describe("Phase 4A bounded public feeds", () => {
  it("bounds reviews and tournament cards", async () => {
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
    });

    await expect(t.query(api.publicReviews.listApproved, {})).resolves.toHaveLength(12);
    await expect(t.query(api.publicContent.publicTournamentList, {})).resolves.toHaveLength(12);
  });
});
