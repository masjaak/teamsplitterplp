import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdmin } from "./admin_auth";
import { getPublicVariantsByProduct, getOrderabilityReadiness } from "./merchVariants";

type MerchProductDoc = Doc<"merchProducts">;
type MerchProductImageDoc = Doc<"merchProductImages">;
type ImageRole = "cover" | "gallery";

const VALID_CATEGORIES = ["apparel", "sticker", "patch", "accessory", "other"] as const;
const VALID_STATUSES = ["in_development", "coming_soon", "available"] as const;

const CATEGORY_LABELS: Record<string, string> = {
  apparel: "Apparel",
  sticker: "Sticker",
  patch: "Patch",
  accessory: "Accessory",
  other: "Other",
};

function assertCategory(category: string) {
  if (!VALID_CATEGORIES.includes(category as never)) {
    throw new ConvexError(`Kategori tidak valid: ${category}`);
  }
}

function assertStatus(status: string) {
  if (!VALID_STATUSES.includes(status as never)) {
    throw new ConvexError(`Status tidak valid: ${status}`);
  }
}

function normalizeSlug(slug: string) {
  return slug
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function cleanText(value: string, maxLength: number) {
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

async function assertUniqueSlug(ctx: { db: { query: Function } }, slug: string, excludeId?: Id<"merchProducts">) {
  const existing = await ctx.db
    .query("merchProducts")
    .withIndex("by_slug", (q: any) => q.eq("slug", slug))
    .unique();
  if (existing && (!excludeId || existing._id !== excludeId)) {
    throw new ConvexError("Slug sudah digunakan oleh produk lain.");
  }
}

/** Check if a product has at least one cover image. */
async function hasValidCover(ctx: any, productId: Id<"merchProducts">): Promise<boolean> {
  const cover = await ctx.db
    .query("merchProductImages")
    .withIndex("by_productId_role_sortOrder", (q: any) =>
      q.eq("productId", productId).eq("role", "cover"),
    )
    .first();
  return cover !== null;
}

async function resolveStorageUrl(
  ctx: { storage: { getUrl: (id: Id<"_storage">) => Promise<string | null> } },
  storageId: Id<"_storage"> | undefined,
): Promise<string | null> {
  if (!storageId) return null;
  try {
    return await ctx.storage.getUrl(storageId);
  } catch {
    return null;
  }
}

/** Public: list visible, non-archived products. */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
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
  },
});

/** Public: get visible product by slug. */
export const getPublicBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const settings = await ctx.db.query("merchSettings").first();
    const sourceMode = settings?.sourceMode ?? "static_fallback";
    if (sourceMode !== "managed") return null;

    const product = await ctx.db
      .query("merchProducts")
      .withIndex("by_slug", (q: any) => q.eq("slug", slug))
      .unique();

    if (!product || !product.isVisible || product.archivedAt) return null;

    return buildPublicProduct(ctx, product);
  },
});

/** Public: get featured visible product. */
export const getFeaturedPublic = query({
  args: {},
  handler: async (ctx) => {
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
  },
});

/** Get managed source mode. Public-safe. */
export const getSourceMode = query({
  args: {},
  handler: async (ctx) => {
    const settings = await ctx.db.query("merchSettings").first();
    return settings?.sourceMode ?? "static_fallback";
  },
});

/** Public: get landing page autoplay settings. */
export const getPublicLandingSettings = query({
  args: {},
  handler: async (ctx) => {
    const settings = await ctx.db.query("merchSettings").first();
    return {
      sourceMode: settings?.sourceMode ?? "static_fallback",
      landingAutoplayEnabled: settings?.landingAutoplayEnabled ?? true,
      landingAutoplayIntervalMs: settings?.landingAutoplayIntervalMs ?? 6000,
      orderingMode: settings?.orderingMode ?? "disabled",
    };
  },
});

async function buildPublicProduct(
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

// ---------------------------------------------------------------------------
// Admin queries
// ---------------------------------------------------------------------------

export const listAdmin = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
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
  },
});

export const getAdminById = query({
  args: { adminToken: v.string(), id: v.id("merchProducts") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdmin(ctx, adminToken);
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
  },
});

export const getCatalogSummary = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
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
  },
});

// ---------------------------------------------------------------------------
// Admin mutations
// ---------------------------------------------------------------------------

export const generateUploadUrl = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    return await ctx.storage.generateUploadUrl();
  },
});

export const createProduct = mutation({
  args: {
    adminToken: v.string(),
    name: v.string(),
    slug: v.string(),
    category: v.string(),
    status: v.string(),
    shortDescription: v.optional(v.string()),
    description: v.optional(v.string()),
    story: v.optional(v.string()),
    priceAmount: v.optional(v.number()),
    priceLabel: v.optional(v.string()),
    sizeLabels: v.optional(v.array(v.string())),
    sizeGuideText: v.optional(v.string()),
    materials: v.optional(v.string()),
    careInstructions: v.optional(v.string()),
    productionNote: v.optional(v.string()),
    sortOrder: v.optional(v.number()),
    isVisible: v.optional(v.boolean()),
    isFeatured: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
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
      createdBy: session.label,
      updatedBy: session.label,
    });

    return { _id: id, slug };
  },
});

export const updateProduct = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("merchProducts"),
    name: v.optional(v.string()),
    slug: v.optional(v.string()),
    category: v.optional(v.string()),
    status: v.optional(v.string()),
    shortDescription: v.optional(v.string()),
    description: v.optional(v.union(v.string(), v.null())),
    story: v.optional(v.union(v.string(), v.null())),
    priceAmount: v.optional(v.union(v.number(), v.null())),
    priceLabel: v.optional(v.union(v.string(), v.null())),
    sizeLabels: v.optional(v.union(v.array(v.string()), v.null())),
    sizeGuideText: v.optional(v.union(v.string(), v.null())),
    materials: v.optional(v.union(v.string(), v.null())),
    careInstructions: v.optional(v.union(v.string(), v.null())),
    productionNote: v.optional(v.union(v.string(), v.null())),
    sortOrder: v.optional(v.number()),
    isVisible: v.optional(v.boolean()),
    isFeatured: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const existing = await ctx.db.get(args.id);
    if (!existing) throw new ConvexError("Produk tidak ditemukan.");
    if (existing.archivedAt) throw new ConvexError("Produk yang sudah diarsipkan tidak bisa diedit.");

    const patch: Record<string, unknown> = { updatedAt: Date.now(), updatedBy: session.label };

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
                void ctx.db.patch(fp._id, { isFeatured: false, updatedAt: Date.now(), updatedBy: session.label });
              }
            }
          });
      }
      patch.isFeatured = args.isFeatured;
    }

    await ctx.db.patch(args.id, patch);
    return { _id: args.id };
  },
});

export const setVisibility = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("merchProducts"),
    isVisible: v.boolean(),
  },
  handler: async (ctx, { adminToken, id, isVisible }) => {
    const session = await requireAdmin(ctx, adminToken);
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
  },
});

export const setFeatured = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("merchProducts"),
    isFeatured: v.boolean(),
  },
  handler: async (ctx, { adminToken, id, isFeatured }) => {
    const session = await requireAdmin(ctx, adminToken);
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
  },
});

export const reorderProducts = mutation({
  args: {
    adminToken: v.string(),
    ids: v.array(v.id("merchProducts")),
  },
  handler: async (ctx, { adminToken, ids }) => {
    const session = await requireAdmin(ctx, adminToken);
    const now = Date.now();
    for (let i = 0; i < ids.length; i++) {
      const product = await ctx.db.get(ids[i]);
      if (!product) throw new ConvexError("Produk tidak ditemukan.");
      await ctx.db.patch(ids[i], { sortOrder: i + 1, updatedAt: now, updatedBy: session.label });
    }
    return { ok: true };
  },
});

export const archiveProduct = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("merchProducts"),
  },
  handler: async (ctx, { adminToken, id }) => {
    const session = await requireAdmin(ctx, adminToken);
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
  },
});

export const restoreProduct = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("merchProducts"),
  },
  handler: async (ctx, { adminToken, id }) => {
    const session = await requireAdmin(ctx, adminToken);
    const product = await ctx.db.get(id);
    if (!product) throw new ConvexError("Produk tidak ditemukan.");
    if (!product.archivedAt) throw new ConvexError("Produk tidak dalam status arsip.");

    await ctx.db.patch(id, {
      archivedAt: undefined,
      updatedAt: Date.now(),
      updatedBy: session.label,
    });

    return { ok: true };
  },
});

// ---------------------------------------------------------------------------
// Image mutations
// ---------------------------------------------------------------------------

export const attachImage = mutation({
  args: {
    adminToken: v.string(),
    productId: v.id("merchProducts"),
    storageId: v.id("_storage"),
    role: v.union(v.literal("cover"), v.literal("gallery")),
    alt: v.optional(v.string()),
  },
  handler: async (ctx, { adminToken, productId, storageId, role, alt }) => {
    const session = await requireAdmin(ctx, adminToken);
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
  },
});

export const updateImageAlt = mutation({
  args: {
    adminToken: v.string(),
    imageId: v.id("merchProductImages"),
    alt: v.string(),
  },
  handler: async (ctx, { adminToken, imageId, alt }) => {
    const session = await requireAdmin(ctx, adminToken);
    const image = await ctx.db.get(imageId);
    if (!image) throw new ConvexError("Gambar tidak ditemukan.");

    await ctx.db.patch(imageId, { alt: cleanText(alt, 240) });
    return { ok: true };
  },
});

export const reorderImages = mutation({
  args: {
    adminToken: v.string(),
    productId: v.id("merchProducts"),
    imageIds: v.array(v.id("merchProductImages")),
  },
  handler: async (ctx, { adminToken, productId, imageIds }) => {
    await requireAdmin(ctx, adminToken);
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
  },
});

export const removeImage = mutation({
  args: {
    adminToken: v.string(),
    imageId: v.id("merchProductImages"),
  },
  handler: async (ctx, { adminToken, imageId }) => {
    const session = await requireAdmin(ctx, adminToken);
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
  },
});

// ---------------------------------------------------------------------------
// Orderability
// ---------------------------------------------------------------------------

export const setProductOrderable = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("merchProducts"),
    isOrderable: v.boolean(),
  },
  handler: async (ctx, { adminToken, id, isOrderable }) => {
    const session = await requireAdmin(ctx, adminToken);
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
  },
});

export const setOrderingMode = mutation({
  args: {
    adminToken: v.string(),
    orderingMode: v.union(v.literal("disabled"), v.literal("request_order")),
  },
  handler: async (ctx, { adminToken, orderingMode }) => {
    const session = await requireAdmin(ctx, adminToken);
    const existing = await ctx.db.query("merchSettings").first();
    const now = Date.now();

    if (existing) {
      await ctx.db.patch(existing._id, { orderingMode, updatedAt: now, updatedBy: session.label });
    } else {
      await ctx.db.insert("merchSettings", { orderingMode, sourceMode: "static_fallback", updatedAt: now, updatedBy: session.label });
    }

    return { ok: true, orderingMode };
  },
});

// ---------------------------------------------------------------------------
// Homepage Showcase
// ---------------------------------------------------------------------------

/** Public: get products selected for the landing page showcase. */
export const getLandingShowcase = query({
  args: {},
  handler: async (ctx) => {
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
  },
});

export const setShowOnLanding = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("merchProducts"),
    showOnLanding: v.boolean(),
  },
  handler: async (ctx, { adminToken, id, showOnLanding }) => {
    const session = await requireAdmin(ctx, adminToken);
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
      updatedAt: Date.now(),
      updatedBy: session.label,
    });

    return { ok: true, showOnLanding };
  },
});

export const setLandingSortOrder = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("merchProducts"),
    landingSortOrder: v.number(),
  },
  handler: async (ctx, { adminToken, id, landingSortOrder }) => {
    const session = await requireAdmin(ctx, adminToken);
    const product = await ctx.db.get(id);
    if (!product) throw new ConvexError("Produk tidak ditemukan.");

    await ctx.db.patch(id, {
      landingSortOrder,
      updatedAt: Date.now(),
      updatedBy: session.label,
    });

    return { ok: true, landingSortOrder };
  },
});

export const reorderLandingProducts = mutation({
  args: {
    adminToken: v.string(),
    ids: v.array(v.id("merchProducts")),
  },
  handler: async (ctx, { adminToken, ids }) => {
    const session = await requireAdmin(ctx, adminToken);
    const now = Date.now();
    for (let i = 0; i < ids.length; i++) {
      const product = await ctx.db.get(ids[i]);
      if (!product) throw new ConvexError("Produk tidak ditemukan.");
      await ctx.db.patch(ids[i], { landingSortOrder: i + 1, updatedAt: now, updatedBy: session.label });
    }
    return { ok: true };
  },
});

const VALID_INTERVALS = [4000, 6000, 8000, 10000, 12000];

export const updateLandingAutoplaySettings = mutation({
  args: {
    adminToken: v.string(),
    landingAutoplayEnabled: v.boolean(),
    landingAutoplayIntervalMs: v.number(),
  },
  handler: async (ctx, { adminToken, landingAutoplayEnabled, landingAutoplayIntervalMs }) => {
    const session = await requireAdmin(ctx, adminToken);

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
  },
});

// ---------------------------------------------------------------------------
// Catalog settings
// ---------------------------------------------------------------------------

export const getAdminSettings = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const settings = await ctx.db.query("merchSettings").first();
    return {
      sourceMode: settings?.sourceMode ?? "static_fallback",
      landingAutoplayEnabled: settings?.landingAutoplayEnabled ?? true,
      landingAutoplayIntervalMs: settings?.landingAutoplayIntervalMs ?? 6000,
      orderingMode: settings?.orderingMode ?? "disabled",
    };
  },
});

export const activateManagedCatalog = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    const session = await requireAdmin(ctx, adminToken);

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
  },
});

export const setSourceMode = mutation({
  args: {
    adminToken: v.string(),
    sourceMode: v.union(v.literal("static_fallback"), v.literal("managed")),
  },
  handler: async (ctx, { adminToken, sourceMode }) => {
    const session = await requireAdmin(ctx, adminToken);
    const existing = await ctx.db.query("merchSettings").first();
    const now = Date.now();

    if (existing) {
      await ctx.db.patch(existing._id, { sourceMode, updatedAt: now, updatedBy: session.label });
    } else {
      await ctx.db.insert("merchSettings", { sourceMode, updatedAt: now, updatedBy: session.label });
    }

    return { ok: true, sourceMode };
  },
});

export const getProductWithImages = query({
  args: { adminToken: v.string(), id: v.id("merchProducts") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdmin(ctx, adminToken);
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
  },
});

export const getAdminPreview = query({
  args: { adminToken: v.string(), id: v.id("merchProducts") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdmin(ctx, adminToken);
    const product = await ctx.db.get(id);
    if (!product) throw new ConvexError("Produk tidak ditemukan.");
    return buildPublicProduct(ctx, product);
  },
});
