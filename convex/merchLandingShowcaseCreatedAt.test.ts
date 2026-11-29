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

// Explicit landing publication: turning "Show on landing" on stamps landingPublishedAt (an old
// product can then be published without recreating it); turning it off clears the stamp.
describe("merch landing publication intent", () => {
  it("stamps landingPublishedAt on show-on-landing and clears it on hide", async () => {
    const { setShowOnLandingImpl } = await import("./lib/merchLandingSettings");
    const t = convexTest(schema, convexModules);
    const id = await t.run(async (ctx) => {
      await ctx.db.insert("merchSettings", { sourceMode: "managed", updatedAt: 1 } as never);
      const productId = await ctx.db.insert("merchProducts", {
        slug: "kaos-lama", name: "Kaos Lama", category: "apparel", status: "available",
        shortDescription: "Lama", isVisible: true, isFeatured: false, sortOrder: 1,
        createdAt: 1, updatedAt: 1,
      });
      const storageId = await ctx.storage.store(new Blob(["img"], { type: "image/webp" }));
      await ctx.db.insert("merchProductImages", { productId, storageId, role: "cover", alt: "c", sortOrder: 0, createdAt: 1 } as never);
      return productId;
    });

    await t.run((ctx) => setShowOnLandingImpl(ctx as never, { adminToken: "x", id, showOnLanding: true }, { label: "a" }));
    const [shown] = await t.query(anyApi.merch.getLandingShowcase, {});
    expect(shown.landingPublishedAt).toBeGreaterThan(1);

    await t.run((ctx) => setShowOnLandingImpl(ctx as never, { adminToken: "x", id, showOnLanding: false }, { label: "a" }));
    const row = await t.run((ctx) => ctx.db.get(id));
    expect(row?.landingPublishedAt).toBeUndefined();
  });
});
