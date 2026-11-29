import { getPublicVariantsByProduct } from "../merchVariants";
import {
  type MerchProductDoc,
  type ImageRole,
  CATEGORY_LABELS,
  resolveStorageUrl,
} from "./merchCatalogPolicy";

import type { QueryCtx } from "../_generated/server";

export async function buildPublicProduct(
  ctx: any,
  product: MerchProductDoc,
) {
  const images = await ctx.db
    .query("merchProductImages")
    .withIndex("by_productId_role_sortOrder", (q: any) =>
      q.eq("productId", product._id).eq("role", "cover"),
    )
    .collect();

  const galleryImages = await ctx.db
    .query("merchProductImages")
    .withIndex("by_productId_role_sortOrder", (q: any) =>
      q.eq("productId", product._id).eq("role", "gallery"),
    )
    .collect();

  const allImages = [...images, ...galleryImages].sort((a, b) => a.sortOrder - b.sortOrder);

  const resolvedImages = await Promise.all(
    allImages.map(async (img) => ({
      storageId: img.storageId,
      url: await resolveStorageUrl(ctx, img.storageId),
      alt: img.alt,
      role: img.role as ImageRole,
      sortOrder: img.sortOrder,
    })),
  );

  const coverUrl = resolvedImages.find((img) => img.role === "cover")?.url ?? null;

  const activeVariants = await getPublicVariantsByProduct(ctx, product._id);
  const isOrderable = !!(
    product.isOrderable &&
    product.isVisible &&
    !product.archivedAt &&
    product.status === "available" &&
    coverUrl &&
    activeVariants.length > 0
  );

  return {
    slug: product.slug,
    name: product.name,
    category: product.category,
    categoryLabel: CATEGORY_LABELS[product.category] ?? product.category,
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
    isFeatured: product.isFeatured,
    sortOrder: product.sortOrder,
    isOrderable,
    variants: activeVariants,
    coverUrl,
    images: resolvedImages.map((img) => ({
      url: img.url,
      alt: img.alt,
      role: img.role,
    })),
  };
}

export async function listPublicImpl(ctx: QueryCtx) {
  const settings = await ctx.db.query("merchSettings").first();
  const sourceMode = settings?.sourceMode ?? "static_fallback";
  if (sourceMode !== "managed") return null;

  const products = await ctx.db
    .query("merchProducts")
    .withIndex("by_isVisible_sortOrder", (q: any) => q.eq("isVisible", true))
    .collect();

  const visible = products
    .filter((p) => !p.archivedAt)
    .sort((a, b) => a.sortOrder - b.sortOrder || a._id.localeCompare(b._id));

  return await Promise.all(visible.map((p) => buildPublicProduct(ctx, p)));
}

export async function getPublicBySlugImpl(
  ctx: QueryCtx,
  { slug }: { slug: string },
) {
  const settings = await ctx.db.query("merchSettings").first();
  const sourceMode = settings?.sourceMode ?? "static_fallback";
  if (sourceMode !== "managed") return null;

  const product = await ctx.db
    .query("merchProducts")
    .withIndex("by_slug", (q: any) => q.eq("slug", slug))
    .unique();

  if (!product || !product.isVisible || product.archivedAt) return null;

  return buildPublicProduct(ctx, product);
}

export async function getFeaturedPublicImpl(ctx: QueryCtx) {
  const settings = await ctx.db.query("merchSettings").first();
  const sourceMode = settings?.sourceMode ?? "static_fallback";
  if (sourceMode !== "managed") return null;

  const featured = await ctx.db
    .query("merchProducts")
    .withIndex("by_isFeatured", (q: any) => q.eq("isFeatured", true))
    .collect();

  const visibleFeatured = featured
    .filter((p) => p.isVisible && !p.archivedAt)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  if (visibleFeatured.length > 0) {
    return buildPublicProduct(ctx, visibleFeatured[0]);
  }

  const fallback = await ctx.db
    .query("merchProducts")
    .withIndex("by_isVisible_sortOrder", (q: any) => q.eq("isVisible", true))
    .collect();

  const visible = fallback.filter((p) => !p.archivedAt).sort((a, b) => a.sortOrder - b.sortOrder);
  if (visible.length === 0) return null;
  return buildPublicProduct(ctx, visible[0]);
}

export async function getSourceModeImpl(ctx: QueryCtx) {
  const settings = await ctx.db.query("merchSettings").first();
  return settings?.sourceMode ?? "static_fallback";
}

export async function getPublicLandingSettingsImpl(ctx: QueryCtx) {
  const settings = await ctx.db.query("merchSettings").first();
  return {
    sourceMode: settings?.sourceMode ?? "static_fallback",
    landingAutoplayEnabled: settings?.landingAutoplayEnabled ?? true,
    landingAutoplayIntervalMs: settings?.landingAutoplayIntervalMs ?? 6000,
    orderingMode: settings?.orderingMode ?? "disabled",
  };
}

export async function getLandingShowcaseImpl(ctx: QueryCtx) {
  const settings = await ctx.db.query("merchSettings").first();
  const sourceMode = settings?.sourceMode ?? "static_fallback";
  if (sourceMode !== "managed") return null;

  // Featured product is always included if eligible.
  const allVisible = await ctx.db
    .query("merchProducts")
    .withIndex("by_isVisible_sortOrder", (q: any) => q.eq("isVisible", true))
    .collect();
  const visibleNonArchived = allVisible.filter((p) => !p.archivedAt);

  const featured = visibleNonArchived.filter((p) => p.isFeatured);

  const explicitlySelected = await ctx.db
    .query("merchProducts")
    .withIndex("by_showOnLanding", (q: any) => q.eq("showOnLanding", true))
    .collect();

  const eligibleSet = new Map<string, typeof explicitlySelected[0]>();
  for (const p of featured) {
    eligibleSet.set(p._id, p);
  }
  for (const p of explicitlySelected) {
    if (p.isVisible && !p.archivedAt && p.showOnLanding) {
      eligibleSet.set(p._id, p);
    }
  }

  const eligible = [...eligibleSet.values()];

  const withCovers = await Promise.all(
    eligible.map(async (p) => {
      const cover = await ctx.db
        .query("merchProductImages")
        .withIndex("by_productId_role_sortOrder", (q: any) =>
          q.eq("productId", p._id).eq("role", "cover"),
        )
        .first();
      if (!cover) return null;
      const coverUrl = await resolveStorageUrl(ctx, cover.storageId);
      if (!coverUrl) return null;

      const galleryImages = await ctx.db
        .query("merchProductImages")
        .withIndex("by_productId_role_sortOrder", (q: any) =>
          q.eq("productId", p._id).eq("role", "gallery"),
        )
        .collect();

      const allImages = [cover, ...galleryImages].sort((a, b) => a.sortOrder - b.sortOrder);

      const resolvedImages = await Promise.all(
        allImages.map(async (img) => ({
          src: await resolveStorageUrl(ctx, img.storageId),
          alt: img.alt,
        })),
      );

      return {
        slug: p.slug,
        name: p.name,
        category: p.category,
        categoryLabel: CATEGORY_LABELS[p.category] ?? p.category,
        status: p.status,
        shortDescription: p.shortDescription,
        priceLabel: p.priceLabel ?? null,
        isFeatured: p.isFeatured,
        landingSortOrder: p.landingSortOrder ?? 999,
        coverUrl,
        coverAlt: cover.alt,
        images: resolvedImages.filter((img): img is { src: string; alt: string } => img.src !== null),
        // Public landing publication rule: only products created after its cutoff replace the archive.
        createdAt: p.createdAt,
        landingPublishedAt: p.landingPublishedAt,
      };
    }),
  );

  const valid = withCovers.filter(Boolean) as Array<{
    slug: string;
    name: string;
    category: string;
    categoryLabel: string;
    status: string;
    shortDescription: string;
    priceLabel: string | null;
    isFeatured: boolean;
    landingSortOrder: number;
    coverUrl: string;
    coverAlt: string;
    images: Array<{ src: string; alt: string }>;
    createdAt: number;
    landingPublishedAt?: number;
  }>;

  // Featured product first, then by landingSortOrder ascending, then by slug.
  valid.sort((a, b) => {
    if (a.isFeatured && !b.isFeatured) return -1;
    if (!a.isFeatured && b.isFeatured) return 1;
    const orderDiff = a.landingSortOrder - b.landingSortOrder;
    if (orderDiff !== 0) return orderDiff;
    return a.slug.localeCompare(b.slug);
  });

  return valid;
}
