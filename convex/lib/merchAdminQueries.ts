import { ConvexError } from "convex/values";
import type { Id } from "../_generated/dataModel";
import { type ImageRole, resolveStorageUrl } from "./merchCatalogPolicy";
import { buildPublicProduct } from "./merchPublicCatalog";

import type { QueryCtx } from "../_generated/server";

export async function listAdminImpl(
  ctx: QueryCtx,
  { adminToken }: { adminToken: string },
) {
  const products = await ctx.db.query("merchProducts").collect();
  const sorted = products.sort((a, b) => a.sortOrder - b.sortOrder || a._id.localeCompare(b._id));

  return await Promise.all(
    sorted.map(async (p) => {
      const images = await ctx.db
        .query("merchProductImages")
        .withIndex("by_productId", (q: any) => q.eq("productId", p._id))
        .collect();
      const cover = images.find((img) => img.role === "cover");
      const coverUrl = cover ? await resolveStorageUrl(ctx, cover.storageId) : null;
      return {
        _id: p._id,
        slug: p.slug,
        name: p.name,
        category: p.category,
        status: p.status,
        isVisible: p.isVisible,
        isFeatured: p.isFeatured,
        sortOrder: p.sortOrder,
        showOnLanding: p.showOnLanding ?? false,
        landingSortOrder: p.landingSortOrder ?? null,
        archivedAt: p.archivedAt ?? null,
        hasCover: images.some((img) => img.role === "cover"),
        coverUrl,
        imageCount: images.length,
        updatedAt: p.updatedAt,
        createdAt: p.createdAt,
      };
    }),
  );
}

export async function getAdminByIdImpl(
  ctx: QueryCtx,
  { adminToken, id }: { adminToken: string; id: Id<"merchProducts"> },
) {
  const product = await ctx.db.get(id);
  if (!product) throw new ConvexError("Produk tidak ditemukan.");

  const images = await ctx.db
    .query("merchProductImages")
    .withIndex("by_productId", (q: any) => q.eq("productId", id))
    .collect();

  const resolvedImages = await Promise.all(
    images.sort((a, b) => a.sortOrder - b.sortOrder).map(async (img) => ({
      _id: img._id,
      storageId: img.storageId,
      url: await resolveStorageUrl(ctx, img.storageId),
      role: img.role as ImageRole,
      alt: img.alt,
      sortOrder: img.sortOrder,
      createdAt: img.createdAt,
    })),
  );

  return {
    _id: product._id,
    slug: product.slug,
    name: product.name,
    category: product.category,
    status: product.status,
    shortDescription: product.shortDescription,
    description: product.description ?? null,
    story: product.story ?? null,
    priceAmount: product.priceAmount ?? null,
    priceLabel: product.priceLabel ?? null,
    sizeLabels: product.sizeLabels ?? [],
    sizeGuideText: product.sizeGuideText ?? null,
    materials: product.materials ?? null,
    careInstructions: product.careInstructions ?? null,
    productionNote: product.productionNote ?? null,
    isVisible: product.isVisible,
    isFeatured: product.isFeatured,
    sortOrder: product.sortOrder,
    archivedAt: product.archivedAt ?? null,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
    images: resolvedImages,
  };
}

export async function getCatalogSummaryImpl(
  ctx: QueryCtx,
  { adminToken }: { adminToken: string },
) {
  const products = await ctx.db.query("merchProducts").collect();
  const total = products.length;
  const visible = products.filter((p) => p.isVisible && !p.archivedAt).length;
  const comingSoon = products.filter((p) => p.status === "coming_soon" && !p.archivedAt).length;
  const noCover = products.filter((p) => !p.archivedAt).length;

  let noCoverCount = 0;
  for (const p of products) {
    if (p.archivedAt) continue;
    const images = await ctx.db
      .query("merchProductImages")
      .withIndex("by_productId_role_sortOrder", (q: any) =>
        q.eq("productId", p._id).eq("role", "cover"),
      )
      .first();
    if (!images) noCoverCount++;
  }

  return { total, visible, comingSoon, noCover: noCoverCount };
}

export async function getAdminSettingsImpl(
  ctx: QueryCtx,
  { adminToken }: { adminToken: string },
) {
  const settings = await ctx.db.query("merchSettings").first();
  return {
    sourceMode: settings?.sourceMode ?? "static_fallback",
    landingAutoplayEnabled: settings?.landingAutoplayEnabled ?? true,
    landingAutoplayIntervalMs: settings?.landingAutoplayIntervalMs ?? 6000,
    orderingMode: settings?.orderingMode ?? "disabled",
  };
}

export async function getProductWithImagesImpl(
  ctx: QueryCtx,
  { adminToken, id }: { adminToken: string; id: Id<"merchProducts"> },
) {
  const product = await ctx.db.get(id);
  if (!product) throw new ConvexError("Produk tidak ditemukan.");

  const images = await ctx.db
    .query("merchProductImages")
    .withIndex("by_productId", (q: any) => q.eq("productId", id))
    .collect();

  const resolvedImages = await Promise.all(
    images.sort((a, b) => a.sortOrder - b.sortOrder).map(async (img) => ({
      _id: img._id,
      url: await resolveStorageUrl(ctx, img.storageId),
      role: img.role as ImageRole,
      alt: img.alt,
      sortOrder: img.sortOrder,
      storageId: img.storageId,
    })),
  );

  return { ...product, images: resolvedImages };
}

export async function getAdminPreviewImpl(
  ctx: QueryCtx,
  { adminToken, id }: { adminToken: string; id: Id<"merchProducts"> },
) {
  const product = await ctx.db.get(id);
  if (!product) throw new ConvexError("Produk tidak ditemukan.");
  return buildPublicProduct(ctx, product);
}
