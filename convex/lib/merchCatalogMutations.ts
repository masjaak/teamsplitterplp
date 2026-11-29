import { ConvexError } from "convex/values";
import type { Id } from "../_generated/dataModel";
import { getOrderabilityReadiness } from "../merchVariants";
import {
  type CreateMerchProductInput,
  type UpdateMerchProductInput,
  assertCategory,
  assertStatus,
  normalizeSlug,
  cleanText,
  assertUniqueSlug,
  hasValidCover,
} from "./merchCatalogPolicy";

import type { MutationCtx } from "../_generated/server";

export async function createProductImpl(
  ctx: MutationCtx,
  args: CreateMerchProductInput,
  session: { session: { label?: string } },
) {
  assertCategory(args.category);
  assertStatus(args.status);

  const name = cleanText(args.name, 120);
  if (!name) throw new ConvexError("Nama produk wajib diisi.");

  const slug = normalizeSlug(args.slug);
  if (!slug) throw new ConvexError("Slug produk wajib diisi.");
  await assertUniqueSlug(ctx, slug);

  const now = Date.now();
  const id = await ctx.db.insert("merchProducts", {
    slug,
    name,
    category: args.category as "apparel" | "sticker" | "patch" | "accessory" | "other",
    status: args.status as "in_development" | "coming_soon" | "available",
    shortDescription: cleanText(args.shortDescription ?? "", 300),
    description: args.description ? cleanText(args.description, 2000) : undefined,
    story: args.story ? cleanText(args.story, 2000) : undefined,
    priceAmount: args.priceAmount !== undefined ? Math.floor(args.priceAmount) : undefined,
    priceLabel: args.priceLabel ? cleanText(args.priceLabel, 60) : undefined,
    sizeLabels: args.sizeLabels?.map((s) => s.trim()).filter(Boolean) ?? undefined,
    sizeGuideText: args.sizeGuideText ? cleanText(args.sizeGuideText, 500) : undefined,
    materials: args.materials ? cleanText(args.materials, 500) : undefined,
    careInstructions: args.careInstructions ? cleanText(args.careInstructions, 500) : undefined,
    productionNote: args.productionNote ? cleanText(args.productionNote, 500) : undefined,
    isVisible: args.isVisible ?? false,
    isFeatured: args.isFeatured ?? false,
    sortOrder: args.sortOrder ?? 0,
    createdAt: now,
    updatedAt: now,
    createdBy: session.session.label,
    updatedBy: session.session.label,
  });

  return { _id: id, slug };
}

export async function updateProductImpl(
  ctx: MutationCtx,
  args: UpdateMerchProductInput,
  session: { session: { label?: string } },
) {
  const existing = await ctx.db.get(args.id);
  if (!existing) throw new ConvexError("Produk tidak ditemukan.");
  if (existing.archivedAt) throw new ConvexError("Produk yang sudah diarsipkan tidak bisa diedit.");

  const patch: Record<string, unknown> = { updatedAt: Date.now(), updatedBy: session.session.label };

  if (args.name !== undefined) {
    const name = cleanText(args.name, 120);
    if (!name) throw new ConvexError("Nama produk wajib diisi.");
    patch.name = name;
  }

  if (args.slug !== undefined) {
    const slug = normalizeSlug(args.slug);
    if (!slug) throw new ConvexError("Slug produk wajib diisi.");
    await assertUniqueSlug(ctx, slug, args.id);
    patch.slug = slug;
  }

  if (args.category !== undefined) {
    assertCategory(args.category);
    patch.category = args.category;
  }

  if (args.status !== undefined) {
    assertStatus(args.status);
    patch.status = args.status;
    if (existing.isOrderable && args.status !== "available") {
      patch.isOrderable = undefined;
    }
  }

  if (args.shortDescription !== undefined) {
    patch.shortDescription = cleanText(args.shortDescription, 300);
  }

  if (args.description !== undefined) {
    patch.description = args.description ? cleanText(args.description, 2000) : undefined;
  }

  if (args.story !== undefined) {
    patch.story = args.story ? cleanText(args.story, 2000) : undefined;
  }

  if (args.priceAmount !== undefined) {
    patch.priceAmount = args.priceAmount !== null ? Math.floor(args.priceAmount) : undefined;
  }

  if (args.priceLabel !== undefined) {
    patch.priceLabel = args.priceLabel ? cleanText(args.priceLabel, 60) : undefined;
  }

  if (args.sizeLabels !== undefined) {
    patch.sizeLabels = args.sizeLabels?.map((s) => s.trim()).filter(Boolean) ?? undefined;
  }

  if (args.sizeGuideText !== undefined) {
    patch.sizeGuideText = args.sizeGuideText ? cleanText(args.sizeGuideText, 500) : undefined;
  }

  if (args.materials !== undefined) {
    patch.materials = args.materials ? cleanText(args.materials, 500) : undefined;
  }

  if (args.careInstructions !== undefined) {
    patch.careInstructions = args.careInstructions ? cleanText(args.careInstructions, 500) : undefined;
  }

  if (args.productionNote !== undefined) {
    patch.productionNote = args.productionNote ? cleanText(args.productionNote, 500) : undefined;
  }

  if (args.sortOrder !== undefined) {
    patch.sortOrder = args.sortOrder;
  }

  if (args.isVisible !== undefined) {
    if (args.isVisible) {
      const cover = await ctx.db
        .query("merchProductImages")
        .withIndex("by_productId_role_sortOrder", (q: any) =>
          q.eq("productId", args.id).eq("role", "cover"),
        )
        .first();
      if (!cover) throw new ConvexError("Produk harus memiliki cover image sebelum ditampilkan.");
    }
    patch.isVisible = args.isVisible;
  }

  if (args.isFeatured !== undefined) {
    if (args.isFeatured) {
      await ctx.db
        .query("merchProducts")
        .withIndex("by_isFeatured", (q: any) => q.eq("isFeatured", true))
        .collect()
        .then((featuredProducts) => {
          for (const fp of featuredProducts) {
            if (fp._id !== args.id && !fp.archivedAt) {
              void ctx.db.patch(fp._id, { isFeatured: false, updatedAt: Date.now(), updatedBy: session.session.label });
            }
          }
        });
    }
    patch.isFeatured = args.isFeatured;
  }

  await ctx.db.patch(args.id, patch);
  return { _id: args.id };
}

export async function setVisibilityImpl(
  ctx: MutationCtx,
  {
    adminToken,
    id,
    isVisible,
  }: { adminToken: string; id: Id<"merchProducts">; isVisible: boolean },
  session: { label?: string },
) {
  const product = await ctx.db.get(id);
  if (!product) throw new ConvexError("Produk tidak ditemukan.");
  if (product.archivedAt) throw new ConvexError("Produk yang diarsipkan tidak dapat diubah visibilitasnya.");

  if (isVisible) {
    if (!await hasValidCover(ctx, id)) {
      throw new ConvexError("Produk harus memiliki cover image sebelum ditampilkan.");
    }
  }

  const patch: Record<string, unknown> = { isVisible, updatedAt: Date.now(), updatedBy: session.label };
  if (!isVisible) {
    if (product.showOnLanding) {
      patch.showOnLanding = undefined;
    }
    if (product.isOrderable) {
      patch.isOrderable = undefined;
    }
  }

  await ctx.db.patch(id, patch);
  return { ok: true, isVisible };
}

export async function setFeaturedImpl(
  ctx: MutationCtx,
  {
    adminToken,
    id,
    isFeatured,
  }: { adminToken: string; id: Id<"merchProducts">; isFeatured: boolean },
  session: { label?: string },
) {
  const product = await ctx.db.get(id);
  if (!product) throw new ConvexError("Produk tidak ditemukan.");
  if (product.archivedAt) throw new ConvexError("Produk yang diarsipkan tidak bisa menjadi featured.");

  if (isFeatured) {
    if (!product.isVisible) {
      throw new ConvexError("Produk harus visible sebelum bisa dijadikan featured.");
    }
    const featuredProducts = await ctx.db
      .query("merchProducts")
      .withIndex("by_isFeatured", (q: any) => q.eq("isFeatured", true))
      .collect();
    for (const fp of featuredProducts) {
      if (fp._id !== id && !fp.archivedAt) {
        await ctx.db.patch(fp._id, { isFeatured: false, updatedAt: Date.now(), updatedBy: session.label });
      }
    }
  }

  const patch: Record<string, unknown> = { isFeatured, updatedAt: Date.now(), updatedBy: session.label };
  if (isFeatured) {
    patch.showOnLanding = true;
    patch.landingPublishedAt = product.landingPublishedAt ?? Date.now();
  }

  await ctx.db.patch(id, patch);

  if (!isFeatured) {
    const featuredProducts = await ctx.db
      .query("merchProducts")
      .withIndex("by_isFeatured", (q: any) => q.eq("isFeatured", true))
      .collect();
    if (featuredProducts.filter((p) => p.isVisible && !p.archivedAt).length === 0) {
      const visible = await ctx.db
        .query("merchProducts")
        .withIndex("by_isVisible_sortOrder", (q: any) => q.eq("isVisible", true))
        .collect();
      const firstVisible = visible.filter((p) => !p.archivedAt).sort((a, b) => a.sortOrder - b.sortOrder)[0];
      if (firstVisible) {
        await ctx.db.patch(firstVisible._id, { isFeatured: true, updatedAt: Date.now(), updatedBy: session.label });
      }
    }
  }

  return { ok: true, isFeatured };
}

export async function reorderProductsImpl(
  ctx: MutationCtx,
  { adminToken, ids }: { adminToken: string; ids: Id<"merchProducts">[] },
  session: { label?: string },
) {
  const now = Date.now();
  for (let i = 0; i < ids.length; i++) {
    const product = await ctx.db.get(ids[i]);
    if (!product) throw new ConvexError("Produk tidak ditemukan.");
    await ctx.db.patch(ids[i], { sortOrder: i + 1, updatedAt: now, updatedBy: session.label });
  }
  return { ok: true };
}

export async function archiveProductImpl(
  ctx: MutationCtx,
  { adminToken, id }: { adminToken: string; id: Id<"merchProducts"> },
  session: { label?: string },
) {
  const product = await ctx.db.get(id);
  if (!product) throw new ConvexError("Produk tidak ditemukan.");
  if (product.archivedAt) throw new ConvexError("Produk sudah diarsipkan.");

  const now = Date.now();
  await ctx.db.patch(id, {
    archivedAt: now,
    isVisible: false,
    isFeatured: false,
    showOnLanding: undefined,
    isOrderable: undefined,
    updatedAt: now,
    updatedBy: session.label,
  });

  if (product.isFeatured) {
    const fallback = await ctx.db
      .query("merchProducts")
      .withIndex("by_isVisible_sortOrder", (q: any) => q.eq("isVisible", true))
      .collect();
    const firstVisible = fallback.filter((p) => !p.archivedAt && p._id !== id).sort((a, b) => a.sortOrder - b.sortOrder)[0];
    if (firstVisible) {
      await ctx.db.patch(firstVisible._id, { isFeatured: true, updatedAt: now, updatedBy: session.label });
    }
  }

  return { ok: true, archivedAt: now };
}

export async function restoreProductImpl(
  ctx: MutationCtx,
  { adminToken, id }: { adminToken: string; id: Id<"merchProducts"> },
  session: { label?: string },
) {
  const product = await ctx.db.get(id);
  if (!product) throw new ConvexError("Produk tidak ditemukan.");
  if (!product.archivedAt) throw new ConvexError("Produk tidak dalam status arsip.");

  await ctx.db.patch(id, {
    archivedAt: undefined,
    updatedAt: Date.now(),
    updatedBy: session.label,
  });

  return { ok: true };
}

export async function setProductOrderableImpl(
  ctx: MutationCtx,
  {
    adminToken,
    id,
    isOrderable,
  }: { adminToken: string; id: Id<"merchProducts">; isOrderable: boolean },
  session: { label?: string },
) {
  const product = await ctx.db.get(id);
  if (!product) throw new ConvexError("Produk tidak ditemukan.");

  if (isOrderable) {
    const readiness = await getOrderabilityReadiness(ctx, id);
    if (!readiness.ok) {
      throw new ConvexError(readiness.reasons.join(" "));
    }
  }

  await ctx.db.patch(id, {
    isOrderable: isOrderable || undefined,
    updatedAt: Date.now(),
    updatedBy: session.label,
  });

  return { ok: true, isOrderable };
}
