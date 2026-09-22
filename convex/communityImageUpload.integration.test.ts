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
      willAppearOnHomepage: true,
    });
    await expect(t.query(api.community.getCommunitySettings, {})).resolves.toMatchObject({
      championShowcases: [
        expect.objectContaining({ id: created.id, imageUrl: expect.any(String) }),
      ],
    });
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
  });
});
