import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdminCapability } from "./admin_auth";

type VariantDoc = Doc<"merchProductVariants">;

const SKU_MAX_LENGTH = 60;
const NAME_MAX_LENGTH = 200;

function cleanSku(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

function validateSku(sku: string): string {
  if (!sku) throw new ConvexError("SKU wajib diisi.");
  const cleaned = cleanSku(sku);
  if (!cleaned) throw new ConvexError("Format SKU tidak valid.");
  if (cleaned.length > SKU_MAX_LENGTH) throw new ConvexError("SKU terlalu panjang.");
  if (!/^[A-Z0-9-]+$/.test(cleaned)) throw new ConvexError("Format SKU tidak valid.");
  return cleaned;
}

async function assertUniqueSku(
  ctx: { db: { query: Function } },
  sku: string,
  excludeId?: Id<"merchProductVariants">,
) {
  const existing = await ctx.db
    .query("merchProductVariants")
    .withIndex("by_sku", (q: any) => q.eq("sku", sku))
    .unique();
  if (existing && (!excludeId || existing._id !== excludeId)) {
    throw new ConvexError("SKU sudah digunakan varian lain.");
  }
}

function normalizeSkuForDisplay(sku: string): string {
  return cleanSku(sku);
}

export const createVariant = mutation({
  args: {
    adminToken: v.string(),
    productId: v.id("merchProducts"),
    sku: v.string(),
    name: v.string(),
    sizeLabel: v.optional(v.string()),
    colorLabel: v.optional(v.string()),
    priceAmount: v.optional(v.number()),
    isActive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { session } = await requireAdminCapability(ctx, args.adminToken, "merch");
    const product = await ctx.db.get(args.productId);
    if (!product) throw new ConvexError("Produk tidak ditemukan.");
    if (product.archivedAt) throw new ConvexError("Produk yang diarsipkan tidak bisa ditambahkan varian.");

    const sku = validateSku(args.sku);
    await assertUniqueSku(ctx, sku);

    const name = args.name.trim().slice(0, NAME_MAX_LENGTH);
    if (!name) throw new ConvexError("Nama varian wajib diisi.");

    if (args.priceAmount !== undefined && args.priceAmount !== null) {
      if (args.priceAmount < 0) throw new ConvexError("Harga varian tidak boleh negatif.");
      if (args.priceAmount !== Math.floor(args.priceAmount)) throw new ConvexError("Harga varian harus bilangan bulat.");
    }

    const existingVariants = await ctx.db
      .query("merchProductVariants")
      .withIndex("by_productId", (q: any) => q.eq("productId", args.productId))
      .collect();

    const nextSortOrder = existingVariants.length > 0
      ? Math.max(...existingVariants.map((v: VariantDoc) => v.sortOrder)) + 1
      : 0;

    const now = Date.now();
    const id = await ctx.db.insert("merchProductVariants", {
      productId: args.productId,
      sku,
      name,
      sizeLabel: args.sizeLabel?.trim() || undefined,
      colorLabel: args.colorLabel?.trim() || undefined,
      priceAmount: args.priceAmount !== undefined && args.priceAmount !== null ? Math.floor(args.priceAmount) : undefined,
      isActive: args.isActive ?? true,
      sortOrder: nextSortOrder,
      createdAt: now,
      updatedAt: now,
      createdBy: session.label,
      updatedBy: session.label,
    });

    return { _id: id, sku };
  },
});

export const updateVariant = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("merchProductVariants"),
    sku: v.optional(v.string()),
    name: v.optional(v.string()),
    sizeLabel: v.optional(v.union(v.string(), v.null())),
    colorLabel: v.optional(v.union(v.string(), v.null())),
    priceAmount: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, args) => {
    const { session } = await requireAdminCapability(ctx, args.adminToken, "merch");
    const existing = await ctx.db.get(args.id);
    if (!existing) throw new ConvexError("Varian tidak ditemukan.");

    const patch: Record<string, unknown> = { updatedAt: Date.now(), updatedBy: session.label };

    if (args.sku !== undefined) {
      const sku = validateSku(args.sku);
      await assertUniqueSku(ctx, sku, args.id);
      patch.sku = sku;
    }

    if (args.name !== undefined) {
      const name = args.name.trim().slice(0, NAME_MAX_LENGTH);
      if (!name) throw new ConvexError("Nama varian wajib diisi.");
      patch.name = name;
    }

    if (args.sizeLabel !== undefined) {
      patch.sizeLabel = args.sizeLabel?.trim() || undefined;
    }

    if (args.colorLabel !== undefined) {
      patch.colorLabel = args.colorLabel?.trim() || undefined;
    }

    if (args.priceAmount !== undefined) {
      if (args.priceAmount !== null) {
        if (args.priceAmount < 0) throw new ConvexError("Harga varian tidak boleh negatif.");
        if (args.priceAmount !== Math.floor(args.priceAmount)) throw new ConvexError("Harga varian harus bilangan bulat.");
        patch.priceAmount = Math.floor(args.priceAmount);
      } else {
        patch.priceAmount = undefined;
      }
    }

    await ctx.db.patch(args.id, patch);
    return { _id: args.id };
  },
});

export const setVariantActive = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("merchProductVariants"),
    isActive: v.boolean(),
  },
  handler: async (ctx, { adminToken, id, isActive }) => {
    const { session } = await requireAdminCapability(ctx, adminToken, "merch");
    const variant = await ctx.db.get(id);
    if (!variant) throw new ConvexError("Varian tidak ditemukan.");

    await ctx.db.patch(id, {
      isActive,
      updatedAt: Date.now(),
      updatedBy: session.label,
    });

    // If deactivating and product was orderable, check if any active variants remain
    if (!isActive) {
      const product = await ctx.db.get(variant.productId);
      if (product?.isOrderable) {
        const activeVariants = await ctx.db
          .query("merchProductVariants")
          .withIndex("by_productId_isActive_sortOrder", (q: any) =>
            q.eq("productId", variant.productId).eq("isActive", true),
          )
          .collect();
        if (activeVariants.length === 0) {
          await ctx.db.patch(variant.productId, { isOrderable: undefined, updatedAt: Date.now(), updatedBy: session.label });
        }
      }
    }

    return { ok: true, isActive };
  },
});

export const reorderVariants = mutation({
  args: {
    adminToken: v.string(),
    productId: v.id("merchProducts"),
    variantIds: v.array(v.id("merchProductVariants")),
  },
  handler: async (ctx, { adminToken, productId, variantIds }) => {
    await requireAdminCapability(ctx, adminToken, "merch");

    const existingVariants = await ctx.db
      .query("merchProductVariants")
      .withIndex("by_productId", (q: any) => q.eq("productId", productId))
      .collect();

    const existingIds = new Set(existingVariants.map((v) => String(v._id)));
    for (const id of variantIds) {
      if (!existingIds.has(String(id))) {
        throw new ConvexError("Salah satu varian bukan milik produk ini.");
      }
    }

    if (variantIds.length !== existingVariants.length) {
      throw new ConvexError("Jumlah varian tidak sesuai.");
    }

    for (let i = 0; i < variantIds.length; i++) {
      await ctx.db.patch(variantIds[i], { sortOrder: i });
    }

    return { ok: true };
  },
});

export const generateVariantsFromSizes = mutation({
  args: {
    adminToken: v.string(),
    productId: v.id("merchProducts"),
  },
  handler: async (ctx, { adminToken, productId }) => {
    const { session } = await requireAdminCapability(ctx, adminToken, "merch");
    const product = await ctx.db.get(productId);
    if (!product) throw new ConvexError("Produk tidak ditemukan.");

    const sizes = product.sizeLabels;
    if (!sizes || sizes.length === 0) {
      throw new ConvexError("Produk belum mempunyai ukuran (sizeLabels).");
    }

    const existingVariants = await ctx.db
      .query("merchProductVariants")
      .withIndex("by_productId", (q: any) => q.eq("productId", productId))
      .collect();

    const existingSkuSet = new Set(existingVariants.map((v: VariantDoc) => v.sku));
    const now = Date.now();
    const created: Array<{ size: string; sku: string }> = [];

    for (let i = 0; i < sizes.length; i++) {
      const size = sizes[i].trim().toUpperCase();
      if (!size) continue;

      const suggestedSku = normalizeSkuForDisplay(`${product.slug}-${size}`);
      const baseSku = suggestedSku;
      let uniqueSku = baseSku;
      let counter = 1;

      while (existingSkuSet.has(uniqueSku)) {
        uniqueSku = `${baseSku}-${counter}`;
        counter++;
      }

      if (existingVariants.some((v: VariantDoc) => v.sizeLabel?.toUpperCase() === size)) {
        continue;
      }

      existingSkuSet.add(uniqueSku);

      await ctx.db.insert("merchProductVariants", {
        productId,
        sku: uniqueSku,
        name: size,
        sizeLabel: size,
        colorLabel: undefined,
        priceAmount: product.priceAmount !== undefined ? Math.floor(product.priceAmount) : undefined,
        isActive: false,
        sortOrder: i,
        createdAt: now,
        updatedAt: now,
        createdBy: session.label,
        updatedBy: session.label,
      });

      created.push({ size, sku: uniqueSku });
    }

    return { ok: true, created: created.length, variants: created };
  },
});

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const getVariantsByProduct = query({
  args: {
    adminToken: v.string(),
    productId: v.id("merchProducts"),
  },
  handler: async (ctx, { adminToken, productId }) => {
    await requireAdminCapability(ctx, adminToken, "merch");

    const variants = await ctx.db
      .query("merchProductVariants")
      .withIndex("by_productId_sortOrder", (q: any) => q.eq("productId", productId))
      .collect();

    const product = await ctx.db.get(productId);

    return variants.map((v: VariantDoc) => ({
      _id: v._id,
      productId: v.productId,
      sku: v.sku,
      name: v.name,
      sizeLabel: v.sizeLabel ?? null,
      colorLabel: v.colorLabel ?? null,
      priceAmount: v.priceAmount ?? null,
      effectivePrice: resolvePrice(v, product),
      isActive: v.isActive,
      sortOrder: v.sortOrder,
      createdAt: v.createdAt,
      updatedAt: v.updatedAt,
      createdBy: v.createdBy,
      updatedBy: v.updatedBy,
    }));
  },
});

export function getPublicVariantsByProduct(
  ctx: any,
  productId: Id<"merchProducts">,
): Promise<Array<{
  variantId: Id<"merchProductVariants">;
  sku: string;
  name: string;
  sizeLabel: string | null;
  colorLabel: string | null;
  resolvedPrice: number | null;
  sortOrder: number;
}>> {
  return ctx.db
    .query("merchProductVariants")
    .withIndex("by_productId_isActive_sortOrder", (q: any) =>
      q.eq("productId", productId).eq("isActive", true),
    )
    .collect()
    .then(async (variants: VariantDoc[]) => {
      const product = await ctx.db.get(productId);
      return variants.map((v: VariantDoc) => ({
        variantId: v._id,
        sku: v.sku,
        name: v.name,
        sizeLabel: v.sizeLabel ?? null,
        colorLabel: v.colorLabel ?? null,
        resolvedPrice: resolvePrice(v, product),
        sortOrder: v.sortOrder,
      }));
    });
}

export { resolvePrice };

function resolvePrice(
  variant: VariantDoc,
  product: Doc<"merchProducts"> | null,
): number | null {
  if (variant.priceAmount !== undefined && variant.priceAmount !== null) {
    return variant.priceAmount;
  }
  if (product?.priceAmount !== undefined && product?.priceAmount !== null) {
    return product.priceAmount;
  }
  return null;
}

export async function getEffectiveVariants(
  ctx: any,
  productId: Id<"merchProducts">,
): Promise<Array<{
  variantId: Id<"merchProductVariants">;
  sku: string;
  name: string;
  sizeLabel: string | null;
  colorLabel: string | null;
  resolvedPrice: number | null;
  sortOrder: number;
}>> {
  const variants = await getPublicVariantsByProduct(ctx, productId);
  return variants.filter((v: { resolvedPrice: number | null }) => v.resolvedPrice !== null);
}

export async function getOrderabilityReadiness(
  ctx: any,
  productId: Id<"merchProducts">,
): Promise<{ ok: boolean; reasons: string[] }> {
  const product = await ctx.db.get(productId);
  if (!product) return { ok: false, reasons: ["Produk tidak ditemukan."] };

  const reasons: string[] = [];

  if (!product.isVisible) reasons.push("Produk masih disembunyikan.");
  if (product.archivedAt) reasons.push("Produk sudah diarsipkan.");
  if (product.status !== "available") reasons.push("Produk belum berstatus Available.");

  const cover = await ctx.db
    .query("merchProductImages")
    .withIndex("by_productId_role_sortOrder", (q: any) =>
      q.eq("productId", productId).eq("role", "cover"),
    )
    .first();
  if (!cover) reasons.push("Cover produk belum tersedia.");

  const settings = await ctx.db.query("merchSettings").first();
  if (settings?.sourceMode !== "managed") reasons.push("Catalog belum dalam mode managed.");

  const activeVariants = await ctx.db
    .query("merchProductVariants")
    .withIndex("by_productId_isActive_sortOrder", (q: any) =>
      q.eq("productId", productId).eq("isActive", true),
    )
    .collect();

  if (activeVariants.length === 0) {
    reasons.push("Belum ada varian aktif.");
  } else {
    for (const v of activeVariants) {
      const resolved = resolvePrice(v, product);
      if (resolved === null) {
        reasons.push(`Varian ${v.name} belum mempunyai harga numerik.`);
      }
    }

    const skuSet = new Set<string>();
    for (const v of activeVariants) {
      if (skuSet.has(v.sku)) {
        reasons.push(`SKU ${v.sku} digunakan oleh lebih dari satu varian aktif.`);
      }
      skuSet.add(v.sku);
    }
  }

  return { ok: reasons.length === 0, reasons };
}
