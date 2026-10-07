import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin, createTestSuperadmin } from "./test_admin_helpers";

function createTest() { return convexTest(schema, convexModules); }
type Test = ReturnType<typeof createTest>;

async function seedFixture(t: Test) {
  return t.run(async ctx => {
    const productId = await ctx.db.insert("merchProducts", {
      name: "Catalog fixture", slug: "catalog-fixture", category: "apparel", status: "available",
      shortDescription: "Fixture", sizeLabels: ["M"], isVisible: false, isFeatured: false,
      sortOrder: 1, createdAt: 1, updatedAt: 1,
    });
    const storageId = await ctx.storage.store(new Blob(["image"], { type: "image/png" }));
    const imageId = await ctx.db.insert("merchProductImages", {
      productId, storageId, role: "cover", alt: "Fixture", sortOrder: 0, createdAt: 1,
    });
    const variantId = await ctx.db.insert("merchProductVariants", {
      productId, name: "Medium", sku: "FIXTURE-M", sizeLabel: "M", priceAmount: 50000,
      isActive: true, sortOrder: 0, createdAt: 1, updatedAt: 1,
    });
    return { productId, storageId, imageId, variantId };
  });
}
type Fixture = Awaited<ReturnType<typeof seedFixture>>;
type Operation = { name: string; invoke: (t: Test, f: Fixture, adminToken: string) => Promise<unknown> };

// 27 active frontend operations plus three historical Merch-owned settings APIs.
// Other uncalled compatibility operations retain their existing guard until ownership is proven.
const operations: Operation[] = [
  { name: "merch.listAdmin", invoke: (t, _, adminToken) => t.query(api.merch.listAdmin, { adminToken }) },
  { name: "merch.getCatalogSummary", invoke: (t, _, adminToken) => t.query(api.merch.getCatalogSummary, { adminToken }) },
  { name: "merch.getAdminSettings", invoke: (t, _, adminToken) => t.query(api.merch.getAdminSettings, { adminToken }) },
  { name: "merch.getAdminById", invoke: (t, f, adminToken) => t.query(api.merch.getAdminById, { adminToken, id: f.productId }) },
  { name: "merch.getProductWithImages", invoke: (t, f, adminToken) => t.query(api.merch.getProductWithImages, { adminToken, id: f.productId }) },
  { name: "merch.getAdminPreview", invoke: (t, f, adminToken) => t.query(api.merch.getAdminPreview, { adminToken, id: f.productId }) },
  { name: "merch.createProduct", invoke: (t, _, adminToken) => t.mutation(api.merch.createProduct, { adminToken, name: "New", slug: "new", category: "apparel", status: "available" }) },
  { name: "merch.updateProduct", invoke: (t, f, adminToken) => t.mutation(api.merch.updateProduct, { adminToken, id: f.productId, name: "Updated" }) },
  { name: "merch.setVisibility", invoke: (t, f, adminToken) => t.mutation(api.merch.setVisibility, { adminToken, id: f.productId, isVisible: false }) },
  { name: "merch.setFeatured", invoke: (t, f, adminToken) => t.mutation(api.merch.setFeatured, { adminToken, id: f.productId, isFeatured: false }) },
  { name: "merch.archiveProduct", invoke: (t, f, adminToken) => t.mutation(api.merch.archiveProduct, { adminToken, id: f.productId }) },
  { name: "merch.restoreProduct", invoke: (t, f, adminToken) => t.mutation(api.merch.restoreProduct, { adminToken, id: f.productId }) },
  { name: "merch.setShowOnLanding", invoke: (t, f, adminToken) => t.mutation(api.merch.setShowOnLanding, { adminToken, id: f.productId, showOnLanding: false }) },
  { name: "merch.setLandingSortOrder", invoke: (t, f, adminToken) => t.mutation(api.merch.setLandingSortOrder, { adminToken, id: f.productId, landingSortOrder: 2 }) },
  { name: "merch.setProductOrderable", invoke: (t, f, adminToken) => t.mutation(api.merch.setProductOrderable, { adminToken, id: f.productId, isOrderable: false }) },
  { name: "merch.generateUploadUrl", invoke: (t, _, adminToken) => t.mutation(api.merch.generateUploadUrl, { adminToken }) },
  { name: "merch.attachImage", invoke: (t, f, adminToken) => t.mutation(api.merch.attachImage, { adminToken, productId: f.productId, storageId: f.storageId, role: "gallery" }) },
  { name: "merch.removeImage", invoke: (t, f, adminToken) => t.mutation(api.merch.removeImage, { adminToken, imageId: f.imageId }) },
  { name: "merch.reorderImages", invoke: (t, f, adminToken) => t.mutation(api.merch.reorderImages, { adminToken, productId: f.productId, imageIds: [f.imageId] }) },
  { name: "merchVariants.getVariantsByProduct", invoke: (t, f, adminToken) => t.query(api.merchVariants.getVariantsByProduct, { adminToken, productId: f.productId }) },
  { name: "merchVariants.createVariant", invoke: (t, f, adminToken) => t.mutation(api.merchVariants.createVariant, { adminToken, productId: f.productId, sku: "FIXTURE-L", name: "Large" }) },
  { name: "merchVariants.updateVariant", invoke: (t, f, adminToken) => t.mutation(api.merchVariants.updateVariant, { adminToken, id: f.variantId, name: "Updated" }) },
  { name: "merchVariants.setVariantActive", invoke: (t, f, adminToken) => t.mutation(api.merchVariants.setVariantActive, { adminToken, id: f.variantId, isActive: false }) },
  { name: "merchVariants.reorderVariants", invoke: (t, f, adminToken) => t.mutation(api.merchVariants.reorderVariants, { adminToken, productId: f.productId, variantIds: [f.variantId] }) },
  { name: "merchVariants.generateVariantsFromSizes", invoke: (t, f, adminToken) => t.mutation(api.merchVariants.generateVariantsFromSizes, { adminToken, productId: f.productId }) },
  { name: "merchOrders.getOrderingReadiness", invoke: (t, _, adminToken) => t.query(api.merchOrders.getOrderingReadiness, { adminToken }) },
  { name: "merchOrders.setOrderingMode", invoke: (t, _, adminToken) => t.mutation(api.merchOrders.setOrderingMode, { adminToken, orderingMode: "request_order" }) },
  { name: "merch.updateLandingAutoplaySettings", invoke: (t, _, adminToken) => t.mutation(api.merch.updateLandingAutoplaySettings, { adminToken, landingAutoplayEnabled: false, landingAutoplayIntervalMs: 8000 }) },
  { name: "merch.activateManagedCatalog", invoke: (t, _, adminToken) => t.mutation(api.merch.activateManagedCatalog, { adminToken }) },
  { name: "merch.setSourceMode", invoke: (t, _, adminToken) => t.mutation(api.merch.setSourceMode, { adminToken, sourceMode: "managed" }) },
];

async function snapshot(t: Test) {
  return t.run(async ctx => ({
    tables: await Promise.all(([
      "merchProducts", "merchProductImages", "merchProductVariants", "merchSettings",
      "merchOrders", "merchOrderItems", "merchOrderEvents",
    ] as const).map(table => ctx.db.query(table).collect())),
    scheduled: await ctx.db.system.query("_scheduled_functions").collect(),
  }));
}

describe("Merch capability parity", () => {
  it.each(operations)("rejects $name without merch before reads or writes", async ({ invoke, name }) => {
    const t = createTest();
    const adminToken = await t.run(ctx => createTestAdmin(ctx, `merch-denied-${name}`, ["hermes_ops"]));
    const fixture = await seedFixture(t);
    const before = await snapshot(t);
    await expect(invoke(t, fixture, adminToken)).rejects.toThrow("Tidak memiliki izin 'merch'.");
    expect(await snapshot(t)).toEqual(before);
  });

  // Session/access state transitions: missing/expired/pending/disabled deny;
  // granted active admin and superadmin admit the same workflow with domain guards intact.
  it.each(["missing", "expired", "pending", "disabled"] as const)("denies %s at query/upload/mutation boundaries", async state => {
    const t = createTest();
    const adminToken = "merch-invalid-session";
    if (state !== "missing") await t.run(async ctx => {
      await createTestAdmin(ctx, adminToken, ["merch"]);
      if (state === "expired") {
        const session = await ctx.db.query("adminSessions").withIndex("by_token", q => q.eq("token", adminToken)).unique();
        await ctx.db.patch(session!._id, { expiresAt: 0 });
      } else {
        const access = (await ctx.db.query("adminAccess").collect())[0];
        await ctx.db.patch(access._id, { status: state });
      }
    });
    const fixture = await seedFixture(t);
    const before = await snapshot(t);
    const code = state === "expired" ? "ADMIN_SESSION_EXPIRED" : "ADMIN_SESSION_INVALID";
    for (const name of ["merch.listAdmin", "merch.generateUploadUrl", "merchVariants.updateVariant", "merchOrders.getOrderingReadiness"]) {
      await expect(operations.find(op => op.name === name)!.invoke(t, fixture, adminToken)).rejects.toMatchObject({ data: { code } });
    }
    expect(await snapshot(t)).toEqual(before);
  });

  it.each(["admin", "superadmin"] as const)("preserves catalog/media/variant readback and actor labels for granted %s", async role => {
    const t = createTest();
    const label = `Merch ${role}`;
    const adminToken = await t.run(ctx => role === "superadmin"
      ? createTestSuperadmin(ctx, `merch-authorized-${role}`, { label })
      : createTestAdmin(ctx, `merch-authorized-${role}`, ["merch"], { label }));
    const product = await t.mutation(api.merch.createProduct, { adminToken, name: "Granted Catalog", slug: "granted", category: "apparel", status: "available", sizeLabels: ["M"] });
    const storageId = await t.run(ctx => ctx.storage.store(new Blob(["cover"], { type: "image/png" })));
    await t.mutation(api.merch.attachImage, { adminToken, productId: product._id, storageId, role: "cover" });
    await t.mutation(api.merch.setVisibility, { adminToken, id: product._id, isVisible: true });
    await t.mutation(api.merch.setFeatured, { adminToken, id: product._id, isFeatured: true });
    await t.mutation(api.merch.activateManagedCatalog, { adminToken });
    const variant = await t.mutation(api.merchVariants.createVariant, { adminToken, productId: product._id, name: "Medium", sku: "GRANTED-M", priceAmount: 50000 });
    await t.mutation(api.merchVariants.updateVariant, { adminToken, id: variant._id, name: "Medium Updated" });
    await t.mutation(api.merch.setProductOrderable, { adminToken, id: product._id, isOrderable: true });
    await t.mutation(api.merch.updateLandingAutoplaySettings, { adminToken, landingAutoplayEnabled: false, landingAutoplayIntervalMs: 8000 });
    await expect(t.query(api.merch.getAdminSettings, { adminToken })).resolves.toMatchObject({ sourceMode: "managed", landingAutoplayEnabled: false });
    await expect(t.query(api.merch.listPublic, {})).resolves.toEqual([expect.objectContaining({ slug: "granted", isOrderable: true, variants: [expect.objectContaining({ name: "Medium Updated" })] })]);
    const rows = await t.run(async ctx => ({ product: await ctx.db.get(product._id), variant: await ctx.db.get(variant._id), images: await ctx.db.query("merchProductImages").collect(), settings: await ctx.db.query("merchSettings").first() }));
    expect(rows.product).toMatchObject({ createdBy: label, updatedBy: label });
    expect(rows.variant).toMatchObject({ createdBy: label, updatedBy: label });
    expect(rows.images[0]).toMatchObject({ createdBy: label });
    expect(rows.settings).toMatchObject({ updatedBy: label });
    await t.mutation(api.merch.archiveProduct, { adminToken, id: product._id });
    await expect(t.query(api.merch.listPublic, {})).resolves.toEqual([]);
    await t.mutation(api.merch.restoreProduct, { adminToken, id: product._id });
    await expect(t.query(api.merch.getAdminById, { adminToken, id: product._id })).resolves.toMatchObject({ archivedAt: null, isVisible: false });
    // Ordering-mode persistence is a separate known audit/schema defect. Here
    // authorization admits its existing readiness rejection without changing rules.
    await expect(t.mutation(api.merchOrders.setOrderingMode, { adminToken, orderingMode: "request_order" })).rejects.toThrow("Belum ada produk yang siap dipesan.");
  });
});
