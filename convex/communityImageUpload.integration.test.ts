import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin, createTestSuperadmin } from "./test_admin_helpers";

function createTest() {
  return convexTest(schema, convexModules);
}

async function storeImage(t: ReturnType<typeof createTest>, value: string) {
  return t.run((ctx) => ctx.storage.store(new Blob([value], { type: "image/png" })));
}

describe("Community Settings image lifecycle", () => {
  it("serializes concurrent creations without losing IDs or duplicating the settings singleton", async () => {
    const t = createTest();
    const adminToken = await t.run((ctx) => createTestSuperadmin(ctx, "concurrent-showcase-create"));
    // convex-test serializes top-level transactions; production uses OCC retries.
    const created = await Promise.all(Array.from({ length: 4 }, (_, index) =>
      t.mutation(anyApi.community.createChampionShowcaseSlide, {
        adminToken, seasonLabel: `Season ${index + 1}`, championTeamName: `Winner ${index + 1}`,
      }),
    ));
    const rows = await t.run((ctx) => ctx.db.query("communitySettings").collect());
    expect(rows).toHaveLength(1);
    expect(new Set(created.map((row) => row.id)).size).toBe(4);
    expect(new Set(rows[0].championShowcases?.map((row) => row.id))).toEqual(new Set(created.map((row) => row.id)));
    const readback = await t.query(anyApi.community.getAdminCommunitySettings, { adminToken });
    expect(new Set(readback.championShowcases.map((row) => row.id))).toEqual(new Set(created.map((row) => row.id)));
  });

  it.each(["update", "reorder", "toggle", "base-settings"] as const)(
    "preserves new creations during concurrent %s operations in either commit order",
    async (operation) => {
      for (const createFirst of [true, false]) {
        const t = createTest();
        const adminToken = await t.run((ctx) => createTestSuperadmin(ctx, `concurrent-${operation}`));
        const existing = await t.mutation(anyApi.community.createChampionShowcaseSlide, {
          adminToken, seasonLabel: "Season 3", championTeamName: "Protected Winner",
        });
        const image = await storeImage(t, "protected-season-3-image");
        await t.mutation(anyApi.community.updateChampionShowcaseSlide, { adminToken, id: existing.id, imageStorageId: image });
        const create = () => t.mutation(anyApi.community.createChampionShowcaseSlide, {
          adminToken, seasonLabel: "New Season", championTeamName: "New Winner",
        });
        const modify = () => operation === "update"
          ? t.mutation(anyApi.community.updateChampionShowcaseSlide, { adminToken, id: existing.id, subtitle: "Edited" })
          : operation === "reorder"
            ? t.mutation(anyApi.community.reorderChampionShowcaseSlides, { adminToken, ids: [existing.id] })
            : operation === "toggle"
              ? t.mutation(anyApi.community.toggleChampionShowcaseSlide, { adminToken, id: existing.id, isActive: false })
              : t.mutation(anyApi.community.upsertCommunitySettings, { adminToken, introText: "Updated intro" });
        const results = await Promise.all(createFirst ? [create(), modify()] : [modify(), create()]);
        const created = results[createFirst ? 0 : 1] as { id: string };
        const readback = await t.query(anyApi.community.getAdminCommunitySettings, { adminToken });
        expect(readback.championShowcases).toHaveLength(2);
        expect(readback.championShowcases.find((row) => row.id === created.id)).toMatchObject({ seasonLabel: "New Season", hasImageStorageId: false });
        const rows = await t.run((ctx) => ctx.db.query("communitySettings").collect());
        expect(rows).toHaveLength(1);
        expect(rows[0].championShowcases?.find((row) => row.id === existing.id)?.imageStorageId).toBe(image);
      }
    },
  );

  it("persists a showcase image, reads it back, and replaces it", async () => {
    const t = createTest();
    const adminToken = await t.run((ctx) =>
      createTestAdmin(ctx, "community-image-admin", ["community_settings"]),
    );
    const imageA = await storeImage(t, "image-a");
    const imageB = await storeImage(t, "image-b");
    const created = await t.mutation(anyApi.community.createChampionShowcaseSlide, {
      adminToken,
      seasonLabel: "Season upload test",
      championTeamName: "Upload Test",
      isActive: false,
    });

    await t.mutation(anyApi.community.updateChampionShowcaseSlide, {
      adminToken,
      id: created.id,
      imageStorageId: imageA,
    });
    await t.mutation(anyApi.community.updateChampionShowcaseSlide, {
      adminToken,
      id: created.id,
      isActive: true,
    });
    const firstAdminRead = await t.query(anyApi.community.getAdminCommunitySettings, {
      adminToken,
    });
    const firstSlide = firstAdminRead.championShowcases.find((slide) => slide.id === created.id);
    expect(firstSlide).toMatchObject({
      imageUrl: expect.any(String),
      isActive: true,
      hasImage: true,
      hasImageStorageId: true,
      willAppearOnHomepage: true,
    });
    const publicSettings = await t.query(api.community.getCommunitySettings, {});
    expect(publicSettings).toMatchObject({
      championShowcases: [
        expect.objectContaining({ id: created.id, imageUrl: expect.any(String) }),
      ],
    });
    expect(publicSettings.championShowcases[0]).not.toHaveProperty("hasImageStorageId");
    await expect(
      t.run(async (ctx) => {
        const row = await ctx.db.query("communitySettings").first();
        return row?.championShowcases?.find((slide) => slide.id === created.id)?.imageStorageId;
      }),
    ).resolves.toBe(imageA);

    await t.mutation(anyApi.community.updateChampionShowcaseSlide, {
      adminToken,
      id: created.id,
      imageStorageId: imageB,
    });
    const secondAdminRead = await t.query(anyApi.community.getAdminCommunitySettings, {
      adminToken,
    });
    const secondSlide = secondAdminRead.championShowcases.find((slide) => slide.id === created.id);
    expect(secondSlide?.imageUrl).toEqual(expect.any(String));
    expect(secondSlide?.imageUrl).not.toBe(firstSlide?.imageUrl);
    await expect(
      t.run(async (ctx) => {
        const row = await ctx.db.query("communitySettings").first();
        return row?.championShowcases?.find((slide) => slide.id === created.id)?.imageStorageId;
      }),
    ).resolves.toBe(imageB);
    await expect(t.run((ctx) => ctx.storage.getUrl(imageA))).resolves.toBeNull();
  });

  it("updates only the Season 3 stable ID when its desktop banner is uploaded", async () => {
    const t = createTest();
    const adminToken = await t.run((ctx) =>
      createTestAdmin(ctx, "community-image-wrong-row", ["community_settings"]),
    );
    const season1 = await t.mutation(anyApi.community.createChampionShowcaseSlide, {
      adminToken,
      seasonLabel: "Season 1",
      championTeamName: "Season 1 Winner",
    });
    const season2 = await t.mutation(anyApi.community.createChampionShowcaseSlide, {
      adminToken,
      seasonLabel: "Season 2",
      championTeamName: "Season 2 Winner",
    });
    const season3 = await t.mutation(anyApi.community.createChampionShowcaseSlide, {
      adminToken,
      seasonLabel: "Season 3",
      championTeamName: "Season 3 Winner",
    });
    const image = await storeImage(t, "season-3-banner");

    await t.mutation(anyApi.community.updateChampionShowcaseSlide, {
      adminToken,
      id: season3.id,
      imageStorageId: image,
    });

    const readback = await t.query(anyApi.community.getAdminCommunitySettings, { adminToken });
    expect(readback.championShowcases.find((slide) => slide.id === season3.id)).toMatchObject({
      hasImageStorageId: true,
      imageUrl: expect.any(String),
    });
    expect(
      readback.championShowcases.find((slide) => slide.id === season1.id)?.hasImageStorageId,
    ).toBe(false);
    expect(
      readback.championShowcases.find((slide) => slide.id === season2.id)?.hasImageStorageId,
    ).toBe(false);
  });

  it("does not issue a storage upload URL to an admin without community_settings", async () => {
    const t = createTest();
    const adminToken = await t.run((ctx) => createTestAdmin(ctx, "community-no-access", []));

    await expect(
      t.mutation(anyApi.community.generateCommunityImageUploadUrl, { adminToken }),
    ).rejects.toThrow();
    await expect(
      t.query(anyApi.community.getAdminCommunitySettings, { adminToken }),
    ).rejects.toThrow();
  });

  it("allows a Superadmin with no explicit permission row", async () => {
    const t = createTest();
    const adminToken = await t.run((ctx) => createTestSuperadmin(ctx, "community-superadmin"));

    await expect(
      t.mutation(anyApi.community.generateCommunityImageUploadUrl, { adminToken }),
    ).resolves.toEqual(expect.any(String));
    const slide = await t.mutation(anyApi.community.createChampionShowcaseSlide, {
      adminToken,
      seasonLabel: "Season 3",
      championTeamName: "Season 3 Winner",
    });
    const image = await storeImage(t, "superadmin-season-3-banner");
    await expect(
      t.mutation(anyApi.community.updateChampionShowcaseSlide, {
        adminToken,
        id: slide.id,
        imageStorageId: image,
      }),
    ).resolves.toMatchObject({ ok: true });
    const readback = await t.query(anyApi.community.getAdminCommunitySettings, { adminToken });
    expect(readback.championShowcases.find((row) => row.id === slide.id)?.hasImageStorageId).toBe(
      true,
    );
  });
});
