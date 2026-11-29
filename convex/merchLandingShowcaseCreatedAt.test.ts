import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";

// The public landing filters merch by createdAt (set once on insert), so the anonymous
// showcase projection must carry it; updatedAt alone is bumped by reorder/sort edits.
describe("merch:getLandingShowcase createdAt projection", () => {
  it("returns each product's createdAt", async () => {
    const t = convexTest(schema, convexModules);
    await t.run(async (ctx) => {
      await ctx.db.insert("merchSettings", { sourceMode: "managed", updatedAt: 1 } as never);
      const productId = await ctx.db.insert("merchProducts", {
        slug: "kaos-plp",
        name: "Kaos PLP",
        category: "apparel",
        status: "available",
        shortDescription: "Kaos resmi",
        isVisible: true,
        isFeatured: false,
        sortOrder: 1,
        showOnLanding: true,
        createdAt: 1_800_000_000_000,
        updatedAt: 1_800_000_000_500,
      });
      const storageId = await ctx.storage.store(new Blob(["img"], { type: "image/webp" }));
      await ctx.db.insert("merchProductImages", {
        productId,
        storageId,
        role: "cover",
        alt: "Kaos PLP",
        sortOrder: 0,
        createdAt: 1,
      } as never);
    });
    const products = await t.query(anyApi.merch.getLandingShowcase, {});
    expect(products).toEqual([
      expect.objectContaining({ slug: "kaos-plp", createdAt: 1_800_000_000_000 }),
    ]);
  });
});
