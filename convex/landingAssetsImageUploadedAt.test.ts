import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin } from "./test_admin_helpers";

// imageUploadedAt changes only when a new file is uploaded into a slot. Toggling isActive or
// editing alt/caption bumps updatedAt but must not look like a new publication to the public
// landing and worker (which compare imageUploadedAt with their cutoff).
describe("landingAssets:listPublic imageUploadedAt", () => {
  it("is set by an upload and unchanged by a later toggle or text edit", async () => {
    vi.useFakeTimers();
    try {
      const t = convexTest(schema, convexModules);
      const adminToken = await t.run((ctx) =>
        createTestAdmin(ctx, "landing-uploaded-at-admin", ["landing_assets"]),
      );
      const storageId = await t.run((ctx) =>
        ctx.storage.store(new Blob(["img"], { type: "image/webp" })),
      );
      const base = { adminToken, slotKey: "community_visual", label: "Community", altText: "Alt" };
      const row = async () =>
        (await t.query(anyApi.landingAssets.listPublic, {})).find(
          (item: { slotKey: string }) => item.slotKey === "community_visual",
        );

      vi.setSystemTime(1_000);
      await t.mutation(anyApi.landingAssets.upsert, { ...base, isActive: true, storageId });
      expect((await row()).imageUploadedAt).toBe(1_000);

      vi.setSystemTime(5_000);
      await t.mutation(anyApi.landingAssets.upsert, { ...base, isActive: false });
      await t.mutation(anyApi.landingAssets.upsert, { ...base, isActive: true, caption: "Baru" });
      const after = await row();
      expect(after.updatedAt).toBe(5_000);
      expect(after.imageUploadedAt).toBe(1_000);
    } finally {
      vi.useRealTimers();
    }
  });

  it("is null for rows without a recorded upload", async () => {
    const t = convexTest(schema, convexModules);
    await t.run(async (ctx) => {
      const storageId = await ctx.storage.store(new Blob(["img"], { type: "image/webp" }));
      await ctx.db.insert("landingImageAssets", {
        slotKey: "app_preview_visual",
        label: "App",
        altText: "Alt",
        storageId,
        isActive: true,
        createdAt: 1,
        updatedAt: 9_999_999_999_999,
      });
    });
    const rows = await t.query(anyApi.landingAssets.listPublic, {});
    const app = rows.find((item: { slotKey: string }) => item.slotKey === "app_preview_visual");
    expect(app.imageUploadedAt).toBeNull();
  });
});
