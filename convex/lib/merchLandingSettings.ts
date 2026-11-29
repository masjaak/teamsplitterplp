import { ConvexError } from "convex/values";
import type { Id } from "../_generated/dataModel";
import { hasValidCover } from "./merchCatalogPolicy";

import type { MutationCtx } from "../_generated/server";

const VALID_INTERVALS = [4000, 6000, 8000, 10000, 12000];

export async function setShowOnLandingImpl(
  ctx: MutationCtx,
  {
    adminToken,
    id,
    showOnLanding,
  }: { adminToken: string; id: Id<"merchProducts">; showOnLanding: boolean },
  session: { label?: string },
) {
  const product = await ctx.db.get(id);
  if (!product) throw new ConvexError("Produk tidak ditemukan.");

  if (!showOnLanding && product.isFeatured) {
    throw new ConvexError("Produk featured tidak dapat dikeluarkan dari homepage. Unfeature terlebih dahulu.");
  }

  if (showOnLanding) {
    if (!product.isVisible) throw new ConvexError("Produk harus visible sebelum ditampilkan di homepage.");
    if (product.archivedAt) throw new ConvexError("Produk yang diarsipkan tidak bisa ditampilkan di homepage.");
    if (!await hasValidCover(ctx, id)) throw new ConvexError("Produk harus memiliki cover image sebelum ditampilkan di homepage.");
  }

  await ctx.db.patch(id, {
    showOnLanding: showOnLanding || undefined,
    landingPublishedAt: showOnLanding ? (product.landingPublishedAt ?? Date.now()) : undefined,
    updatedAt: Date.now(),
    updatedBy: session.label,
  });

  return { ok: true, showOnLanding };
}

export async function setLandingSortOrderImpl(
  ctx: MutationCtx,
  {
    adminToken,
    id,
    landingSortOrder,
  }: { adminToken: string; id: Id<"merchProducts">; landingSortOrder: number },
  session: { label?: string },
) {
  const product = await ctx.db.get(id);
  if (!product) throw new ConvexError("Produk tidak ditemukan.");

  await ctx.db.patch(id, {
    landingSortOrder,
    updatedAt: Date.now(),
    updatedBy: session.label,
  });

  return { ok: true, landingSortOrder };
}

export async function reorderLandingProductsImpl(
  ctx: MutationCtx,
  { adminToken, ids }: { adminToken: string; ids: Id<"merchProducts">[] },
  session: { label?: string },
) {
  const now = Date.now();
  for (let i = 0; i < ids.length; i++) {
    const product = await ctx.db.get(ids[i]);
    if (!product) throw new ConvexError("Produk tidak ditemukan.");
    await ctx.db.patch(ids[i], { landingSortOrder: i + 1, updatedAt: now, updatedBy: session.label });
  }
  return { ok: true };
}

export async function updateLandingAutoplaySettingsImpl(
  ctx: MutationCtx,
  {
    adminToken,
    landingAutoplayEnabled,
    landingAutoplayIntervalMs,
  }: {
    adminToken: string;
    landingAutoplayEnabled: boolean;
    landingAutoplayIntervalMs: number;
  },
  session: { label?: string },
) {

  if (!VALID_INTERVALS.includes(landingAutoplayIntervalMs)) {
    throw new ConvexError(`Interval tidak valid. Pilih: ${VALID_INTERVALS.join(", ")} ms.`);
  }

  const existing = await ctx.db.query("merchSettings").first();
  const now = Date.now();

  if (existing) {
    await ctx.db.patch(existing._id, {
      landingAutoplayEnabled,
      landingAutoplayIntervalMs,
      updatedAt: now,
      updatedBy: session.label,
    });
  } else {
    await ctx.db.insert("merchSettings", {
      sourceMode: "static_fallback",
      landingAutoplayEnabled,
      landingAutoplayIntervalMs,
      updatedAt: now,
      updatedBy: session.label,
    });
  }

  return { ok: true, landingAutoplayEnabled, landingAutoplayIntervalMs };
}

export async function activateManagedCatalogImpl(
  ctx: MutationCtx,
  { adminToken }: { adminToken: string },
  session: { label?: string },
) {

  const visibleProducts = await ctx.db
    .query("merchProducts")
    .withIndex("by_isVisible_sortOrder", (q: any) => q.eq("isVisible", true))
    .collect();

  const visibleNonArchived = visibleProducts.filter((p) => !p.archivedAt);

  if (visibleNonArchived.length === 0) {
    throw new ConvexError("Minimal satu produk visible diperlukan sebelum mengaktifkan managed catalog.");
  }

  for (const p of visibleNonArchived) {
    const cover = await ctx.db
      .query("merchProductImages")
      .withIndex("by_productId_role_sortOrder", (q: any) =>
        q.eq("productId", p._id).eq("role", "cover"),
      )
      .first();
    if (!cover) {
      throw new ConvexError(`Produk "${p.name}" tidak memiliki cover image. Upload cover sebelum aktivasi.`);
    }
  }

  const existing = await ctx.db.query("merchSettings").first();
  const now = Date.now();

  if (existing) {
    await ctx.db.patch(existing._id, {
      sourceMode: "managed",
      updatedAt: now,
      updatedBy: session.label,
    });
  } else {
    await ctx.db.insert("merchSettings", {
      sourceMode: "managed",
      updatedAt: now,
      updatedBy: session.label,
    });
  }

  return { ok: true, sourceMode: "managed" };
}

export async function setSourceModeImpl(
  ctx: MutationCtx,
  {
    adminToken,
    sourceMode,
  }: { adminToken: string; sourceMode: "static_fallback" | "managed" },
  session: { label?: string },
) {
  const existing = await ctx.db.query("merchSettings").first();
  const now = Date.now();

  if (existing) {
    await ctx.db.patch(existing._id, { sourceMode, updatedAt: now, updatedBy: session.label });
  } else {
    await ctx.db.insert("merchSettings", { sourceMode, updatedAt: now, updatedBy: session.label });
  }

  return { ok: true, sourceMode };
}
