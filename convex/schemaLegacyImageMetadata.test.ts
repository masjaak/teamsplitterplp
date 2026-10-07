import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";

import { createTestSuperadmin } from "./test_admin_helpers";

const ADMIN_TOKEN = "schema-compatibility-admin-token";
const root = fileURLToPath(new URL("..", import.meta.url));

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedProductionStyleRows(t: ReturnType<typeof createTest>) {
  return await t.run(async (ctx) => {
    const now = 1_783_781_000_000;
    const currentStorageId = await ctx.storage.store(new Blob(["current"]));
    const legacyStorageId = await ctx.storage.store(new Blob(["legacy"]));
    await createTestSuperadmin(ctx, ADMIN_TOKEN, { label: "Schema compatibility", now });

    const communityId = await ctx.db.insert("communitySettings", {
      heroImageStorageId: currentStorageId,
      heroImageOriginalStorageId: legacyStorageId,
      heroImageWebStorageId: legacyStorageId,
      heroImageThumbnailStorageId: legacyStorageId,
      championPhotoStorageId: currentStorageId,
      championPhotoOriginalStorageId: legacyStorageId,
      championPhotoWebStorageId: legacyStorageId,
      championPhotoThumbnailStorageId: legacyStorageId,
      upcomingEvents: [
        {
          id: "event-1",
          title: "Event",
          imageStorageId: currentStorageId,
          imageOriginalStorageId: legacyStorageId,
          imageWebStorageId: legacyStorageId,
          imageThumbnailStorageId: legacyStorageId,
          mobileImageStorageId: currentStorageId,
          mobileImageOriginalStorageId: legacyStorageId,
          mobileImageWebStorageId: legacyStorageId,
          mobileImageThumbnailStorageId: legacyStorageId,
          isActive: true,
          sortOrder: 0,
          createdAt: now,
          updatedAt: now,
        },
      ],
      championShowcases: [
        {
          id: "showcase-1",
          seasonLabel: "Season 1",
          title: "Champion",
          championTeamName: "Team",
          imageStorageId: currentStorageId,
          imageOriginalStorageId: legacyStorageId,
          imageWebStorageId: legacyStorageId,
          imageThumbnailStorageId: legacyStorageId,
          mobileImageStorageId: currentStorageId,
          mobileImageOriginalStorageId: legacyStorageId,
          mobileImageWebStorageId: legacyStorageId,
          mobileImageThumbnailStorageId: legacyStorageId,
          isActive: true,
          sortOrder: 0,
          createdAt: now,
          updatedAt: now,
        },
      ],
      updatedAt: now,
    });
    const landingId = await ctx.db.insert("landingImageAssets", {
      slotKey: "hero_visual",
      label: "Hero",
      altText: "Hero",
      storageId: currentStorageId,
      originalStorageId: legacyStorageId,
      webStorageId: legacyStorageId,
      thumbnailStorageId: legacyStorageId,
      images: [
        {
          storageId: currentStorageId,
          originalStorageId: legacyStorageId,
          webStorageId: legacyStorageId,
          thumbnailStorageId: legacyStorageId,
          sortOrder: 1,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        },
      ],
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("storageAuditHistory", {
      previousStorageId: legacyStorageId,
      newStorageId: currentStorageId,
      replacedBy: "legacy-migration",
      replacedAt: now,
      originalSize: 100,
      optimizedSize: 50,
      contentType: "image/webp",
      documentId: String(landingId),
      table: "landingImageAssets",
      field: "storageId",
      slotKey: "hero_visual",
    });
    return { communityId, landingId };
  });
}

describe("legacy image metadata schema compatibility", () => {
  it("accepts precise optional production metadata and documents without it", async () => {
    const t = createTest();
    await expect(seedProductionStyleRows(t)).resolves.toBeDefined();
    await expect(
      t.run((ctx) =>
        ctx.db.insert("communitySettings", {
          introText: "No legacy metadata",
          updatedAt: 1,
        }),
      ),
    ).resolves.toBeDefined();
  });

  it("rejects malformed storage IDs and audit metadata", async () => {
    const t = createTest();
    const cases = [
      ["communitySettings", { heroImageOriginalStorageId: 42 }],
      [
        "communitySettings",
        {
          championShowcases: [
            {
              id: "bad",
              seasonLabel: "Bad",
              title: "Bad",
              championTeamName: "Bad",
              imageOriginalStorageId: 42,
              isActive: false,
              sortOrder: 0,
              createdAt: 1,
              updatedAt: 1,
            },
          ],
        },
      ],
      [
        "landingImageAssets",
        {
          slotKey: "bad",
          label: "Bad",
          altText: "Bad",
          originalStorageId: 42,
          isActive: false,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      [
        "storageAuditHistory",
        {
          newStorageId: 42,
          replacedBy: "bad",
          replacedAt: 1,
          originalSize: "100",
          documentId: "bad",
          table: "bad",
          field: "bad",
        },
      ],
    ] as const;
    for (const [table, value] of cases) {
      await expect(t.run((ctx) => ctx.db.insert(table, value as never))).rejects.toThrow();
    }
  });

  it("keeps current public and admin projections unchanged", async () => {
    const t = createTest();
    const { communityId, landingId } = await seedProductionStyleRows(t);
    const before = {
      community: await t.query(api.community.getCommunitySettings, {}),
      communityAdmin: await t.query(api.community.getAdminCommunitySettings, {
        adminToken: ADMIN_TOKEN,
      }),
      landing: await t.query(api.landingAssets.listPublic, {}),
      landingAdmin: await t.query(api.landingAssets.listAdmin, { adminToken: ADMIN_TOKEN }),
    };
    expect(JSON.stringify(before)).not.toMatch(/OriginalStorageId|WebStorageId|ThumbnailStorageId/);
    expect(before.landing.find((row) => row.slotKey === "hero_visual")?.images).toHaveLength(1);

    await t.run(async (ctx) => {
      const community = await ctx.db.get(communityId);
      await ctx.db.replace(communityId, {
        ...community,
        heroImageOriginalStorageId: undefined,
        heroImageWebStorageId: undefined,
        heroImageThumbnailStorageId: undefined,
        championPhotoOriginalStorageId: undefined,
        championPhotoWebStorageId: undefined,
        championPhotoThumbnailStorageId: undefined,
        upcomingEvents: community?.upcomingEvents?.map((row) => ({
          ...row,
          imageOriginalStorageId: undefined,
          imageWebStorageId: undefined,
          imageThumbnailStorageId: undefined,
          mobileImageOriginalStorageId: undefined,
          mobileImageWebStorageId: undefined,
          mobileImageThumbnailStorageId: undefined,
        })),
        championShowcases: community?.championShowcases?.map((row) => ({
          ...row,
          imageOriginalStorageId: undefined,
          imageWebStorageId: undefined,
          imageThumbnailStorageId: undefined,
          mobileImageOriginalStorageId: undefined,
          mobileImageWebStorageId: undefined,
          mobileImageThumbnailStorageId: undefined,
        })),
      });
      const landing = await ctx.db.get(landingId);
      await ctx.db.replace(landingId, {
        ...landing,
        originalStorageId: undefined,
        webStorageId: undefined,
        thumbnailStorageId: undefined,
        images: landing?.images?.map((image) => ({
          ...image,
          originalStorageId: undefined,
          webStorageId: undefined,
          thumbnailStorageId: undefined,
        })),
      });
    });

    await expect(t.query(api.community.getCommunitySettings, {})).resolves.toEqual(
      before.community,
    );
    await expect(
      t.query(api.community.getAdminCommunitySettings, { adminToken: ADMIN_TOKEN }),
    ).resolves.toEqual(before.communityAdmin);
    await expect(t.query(api.landingAssets.listPublic, {})).resolves.toEqual(before.landing);
    await expect(
      t.query(api.landingAssets.listAdmin, { adminToken: ADMIN_TOKEN }),
    ).resolves.toEqual(before.landingAdmin);
  });

  it("does not reactivate storage migration or cleanup code", () => {
    expect(existsSync(`${root}/convex/adminStorageMigration.ts`)).toBe(false);
    expect(existsSync(`${root}/convex/adminStorageAudit.ts`)).toBe(false);
    expect(readFileSync(`${root}/convex/community.ts`, "utf8")).not.toMatch(
      /migrateCommunity|OriginalStorageId|WebStorageId|ThumbnailStorageId/,
    );
    const landingAssetSources = [
      "landingAssets.ts",
      "landingAssetTypes.ts",
      "landingAssetImageProjection.ts",
      "landingUpcomingEventProjection.ts",
    ].map((file) => readFileSync(`${root}/convex/${file}`, "utf8")).join("\n");
    expect(landingAssetSources).not.toMatch(
      /migrateLandingAsset|originalStorageId|webStorageId|thumbnailStorageId/,
    );
  });
});
