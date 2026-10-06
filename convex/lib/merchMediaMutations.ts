import { ConvexError } from "convex/values";
import type { Id } from "../_generated/dataModel";
import { cleanText } from "./merchCatalogPolicy";

import type { MutationCtx } from "../_generated/server";

export async function attachImageImpl(
  ctx: MutationCtx,
  {
    adminToken,
    productId,
    storageId,
    role,
    alt,
  }: {
    adminToken: string;
    productId: Id<"merchProducts">;
    storageId: Id<"_storage">;
    role: "cover" | "gallery";
    alt?: string;
  },
  session: { label?: string },
) {
  const product = await ctx.db.get(productId);
  if (!product) throw new ConvexError("Produk tidak ditemukan.");

  const now = Date.now();
  const altText = alt ? cleanText(alt, 240) : `${product.name} ${role === "cover" ? "cover" : "gallery"} image`;

  if (role === "cover") {
    const existingCover = await ctx.db
      .query("merchProductImages")
      .withIndex("by_productId_role_sortOrder", (q: any) =>
        q.eq("productId", productId).eq("role", "cover"),
      )
      .collect();

    for (const img of existingCover) {
      await ctx.db.patch(img._id, { role: "gallery", alt: img.alt, sortOrder: img.sortOrder });
    }
  }

  const existingImages = await ctx.db
    .query("merchProductImages")
    .withIndex("by_productId", (q: any) => q.eq("productId", productId))
    .collect();

  const nextSortOrder = existingImages.length;

  const id = await ctx.db.insert("merchProductImages", {
    productId,
    storageId,
    role,
    alt: altText,
    sortOrder: nextSortOrder,
    createdAt: now,
    createdBy: session.label,
  });

  return { _id: id, role, sortOrder: nextSortOrder };
}

export async function updateImageAltImpl(
  ctx: MutationCtx,
  {
    adminToken,
    imageId,
    alt,
  }: { adminToken: string; imageId: Id<"merchProductImages">; alt: string },
) {
  const image = await ctx.db.get(imageId);
  if (!image) throw new ConvexError("Gambar tidak ditemukan.");

  await ctx.db.patch(imageId, { alt: cleanText(alt, 240) });
  return { ok: true };
}

export async function reorderImagesImpl(
  ctx: MutationCtx,
  {
    adminToken,
    productId,
    imageIds,
  }: {
    adminToken: string;
    productId: Id<"merchProducts">;
    imageIds: Id<"merchProductImages">[];
  },
) {
  const existingImages = await ctx.db
    .query("merchProductImages")
    .withIndex("by_productId", (q: any) => q.eq("productId", productId))
    .collect();

  const existingIds = new Set(existingImages.map((img) => String(img._id)));
  for (const id of imageIds) {
    if (!existingIds.has(String(id))) {
      throw new ConvexError("Salah satu gambar bukan milik produk ini.");
    }
  }

  if (imageIds.length !== existingImages.length) {
    throw new ConvexError("Jumlah gambar tidak sesuai.");
  }

  for (let i = 0; i < imageIds.length; i++) {
    await ctx.db.patch(imageIds[i], { sortOrder: i });
  }

  return { ok: true };
}

export async function removeImageImpl(
  ctx: MutationCtx,
  {
    adminToken,
    imageId,
  }: { adminToken: string; imageId: Id<"merchProductImages"> },
  session: { label?: string },
) {
  const image = await ctx.db.get(imageId);
  if (!image) throw new ConvexError("Gambar tidak ditemukan.");

  const wasCover = image.role === "cover";

  try {
    await ctx.storage.delete(image.storageId);
  } catch {
    // Best effort; storage may already be gone.
  }

  await ctx.db.delete(imageId);

  // If the last cover was removed, unset showOnLanding for the product.
  if (wasCover) {
    const remainingCovers = await ctx.db
      .query("merchProductImages")
      .withIndex("by_productId_role_sortOrder", (q: any) =>
        q.eq("productId", image.productId).eq("role", "cover"),
      )
      .collect();
    if (remainingCovers.length === 0) {
      const product = await ctx.db.get(image.productId);
      if (product) {
  const patch: Record<string, unknown> = { updatedAt: Date.now(), updatedBy: session.label };
        if (product.showOnLanding) patch.showOnLanding = undefined;
        if (product.isOrderable) patch.isOrderable = undefined;
        await ctx.db.patch(image.productId, patch);
      }
    }
  }

  return { ok: true };
}
