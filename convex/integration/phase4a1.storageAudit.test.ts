import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { convexModules } from "../test.setup";

const ADMIN_TOKEN = "phase4a1-audit-admin-token";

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
      label: "Phase 4A.1",
    });
  });
}

describe("Convex Storage Reference Audit", () => {
  it("fails when no admin token is provided", async () => {
    const t = createTest();
    await expect(
      t.query(api.adminStorageAudit.run, { adminToken: "invalid-token" })
    ).rejects.toThrow();
  });

  it("identifies active, inactive, historical, and orphan storage files correctly", async () => {
    const t = createTest();
    await seedAdmin(t);

    let heroId: any;
    let activeAssetId: any;
    let inactiveEventId: any;
    let historicalRoomId: any;
    let orphanId: any;

    await t.run(async (ctx) => {
      // Store dummy files in Convex storage to get valid storage IDs
      heroId = await ctx.storage.store(new Blob(["hero-data"], { type: "image/png" }));
      activeAssetId = await ctx.storage.store(new Blob(["asset-data"], { type: "image/png" }));
      inactiveEventId = await ctx.storage.store(new Blob(["event-data"], { type: "image/png" }));
      historicalRoomId = await ctx.storage.store(new Blob(["room-data"], { type: "image/png" }));
      orphanId = await ctx.storage.store(new Blob(["orphan-data"], { type: "image/png" }));
    });

    await t.run(async (ctx) => {
      const now = Date.now();

      // 1. Active: communitySettings heroImageStorageId
      await ctx.db.insert("communitySettings", {
        heroImageStorageId: heroId,
      });

      // 2. Active: landingImageAssets top-level
      await ctx.db.insert("landingImageAssets", {
        slotKey: "hero_visual",
        label: "Hero",
        altText: "Hero Alt",
        storageId: activeAssetId,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      });

      // 3. Inactive: communitySettings inactive upcoming event image
      await ctx.db.insert("communitySettings", {
        upcomingEvents: [
          {
            id: "event-1",
            title: "Upcoming Event 1",
            imageStorageId: inactiveEventId,
            isActive: false,
            sortOrder: 1,
            createdAt: now,
            updatedAt: now,
          }
        ],
      });

      // 4. Historical: rooms winner photo from a finished/closed room
      await ctx.db.insert("rooms", {
        roomCode: "TEST1",
        title: "Test Room",
        status: "Finished", // Finished/Closed room is historical
        matchTime: "Sabtu, 20:00 WIB",
        registrationDeadline: "Jumat, 20:00 WIB",
        maxPlayers: 20,
        closedMessage: "Registration closed",
        winnerPhotoLandscapeStorageId: historicalRoomId,
        createdAt: now,
        updatedAt: now,
      });
    });

    // Run the audit
    const report = await t.query(api.adminStorageAudit.run, { adminToken: ADMIN_TOKEN });
    
    expect(report).toBeDefined();
    expect(report.summary).toEqual({
      totalFiles: 5,
      totalBytes: expect.any(Number),
      activeReferencedCount: 2,
      activeReferencedBytes: expect.any(Number),
      inactiveReferencedCount: 1,
      inactiveReferencedBytes: expect.any(Number),
      historicalReferencedCount: 1,
      historicalReferencedBytes: expect.any(Number),
      orphanCandidateCount: 1,
      orphanCandidateBytes: expect.any(Number),
      unknownReferenceCount: 0,
      unknownReferenceBytes: 0,
    });

    const fileMap = new Map(report.files.map((f: any) => [f.id, f]));
    
    expect(fileMap.get(heroId).classification).toBe("active referenced");
    expect(fileMap.get(activeAssetId).classification).toBe("active referenced");
    expect(fileMap.get(inactiveEventId).classification).toBe("inactive referenced");
    expect(fileMap.get(historicalRoomId).classification).toBe("historical referenced");
    expect(fileMap.get(orphanId).classification).toBe("orphan candidate");
  });
});
