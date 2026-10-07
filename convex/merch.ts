import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin, requireAdminCapability } from "./admin_auth";
import { listPublicImpl, getPublicBySlugImpl, getFeaturedPublicImpl, getSourceModeImpl, getPublicLandingSettingsImpl, getLandingShowcaseImpl } from "./lib/merchPublicCatalog";
import { setShowOnLandingImpl, setLandingSortOrderImpl, reorderLandingProductsImpl, updateLandingAutoplaySettingsImpl, activateManagedCatalogImpl, setSourceModeImpl } from "./lib/merchLandingSettings";
import { listAdminImpl, getAdminByIdImpl, getCatalogSummaryImpl, getAdminSettingsImpl, getProductWithImagesImpl, getAdminPreviewImpl } from "./lib/merchAdminQueries";
import { createProductImpl, updateProductImpl, setVisibilityImpl, setFeaturedImpl, reorderProductsImpl, archiveProductImpl, restoreProductImpl, setProductOrderableImpl } from "./lib/merchCatalogMutations";
import { attachImageImpl, updateImageAltImpl, reorderImagesImpl, removeImageImpl } from "./lib/merchMediaMutations";

/** Public: list visible, non-archived products. */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    return listPublicImpl(ctx);
  },
});

/** Public: get visible product by slug. */
export const getPublicBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    return getPublicBySlugImpl(ctx, { slug });
  },
});

/** Public: get featured visible product. */
export const getFeaturedPublic = query({
  args: {},
  handler: async (ctx) => {
    return getFeaturedPublicImpl(ctx);
  },
});

/** Get managed source mode. Public-safe. */
export const getSourceMode = query({
  args: {},
  handler: async (ctx) => {
    return getSourceModeImpl(ctx);
  },
});

/** Public: get landing page autoplay settings. */
export const getPublicLandingSettings = query({
  args: {},
  handler: async (ctx) => {
    return getPublicLandingSettingsImpl(ctx);
  },
});

// ---------------------------------------------------------------------------
// Admin queries
// ---------------------------------------------------------------------------

export const listAdmin = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdminCapability(ctx, adminToken, "merch");
    return listAdminImpl(ctx, { adminToken });
  },
});

export const getAdminById = query({
  args: { adminToken: v.string(), id: v.id("merchProducts") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdminCapability(ctx, adminToken, "merch");
    return getAdminByIdImpl(ctx, { adminToken, id });
  },
});

export const getCatalogSummary = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdminCapability(ctx, adminToken, "merch");
    return getCatalogSummaryImpl(ctx, { adminToken });
  },
});

// ---------------------------------------------------------------------------
// Admin mutations
// ---------------------------------------------------------------------------

export const generateUploadUrl = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdminCapability(ctx, adminToken, "merch");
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
    const session = await requireAdminCapability(ctx, args.adminToken, "merch");
    return createProductImpl(ctx, args, session);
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
    const session = await requireAdminCapability(ctx, args.adminToken, "merch");
    return updateProductImpl(ctx, args, session);
  },
});

export const setVisibility = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("merchProducts"),
    isVisible: v.boolean(),
  },
  handler: async (ctx, { adminToken, id, isVisible }) => {
    const { session } = await requireAdminCapability(ctx, adminToken, "merch");
    return setVisibilityImpl(ctx, { adminToken, id, isVisible }, session);
  },
});

export const setFeatured = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("merchProducts"),
    isFeatured: v.boolean(),
  },
  handler: async (ctx, { adminToken, id, isFeatured }) => {
    const { session } = await requireAdminCapability(ctx, adminToken, "merch");
    return setFeaturedImpl(ctx, { adminToken, id, isFeatured }, session);
  },
});

export const reorderProducts = mutation({
  args: {
    adminToken: v.string(),
    ids: v.array(v.id("merchProducts")),
  },
  handler: async (ctx, { adminToken, ids }) => {
    const session = await requireAdmin(ctx, adminToken);
    return reorderProductsImpl(ctx, { adminToken, ids }, session);
  },
});

export const archiveProduct = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("merchProducts"),
  },
  handler: async (ctx, { adminToken, id }) => {
    const { session } = await requireAdminCapability(ctx, adminToken, "merch");
    return archiveProductImpl(ctx, { adminToken, id }, session);
  },
});

export const restoreProduct = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("merchProducts"),
  },
  handler: async (ctx, { adminToken, id }) => {
    const { session } = await requireAdminCapability(ctx, adminToken, "merch");
    return restoreProductImpl(ctx, { adminToken, id }, session);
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
    const { session } = await requireAdminCapability(ctx, adminToken, "merch");
    return attachImageImpl(ctx, { adminToken, productId, storageId, role, alt }, session);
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
    return updateImageAltImpl(ctx, { adminToken, imageId, alt });
  },
});

export const reorderImages = mutation({
  args: {
    adminToken: v.string(),
    productId: v.id("merchProducts"),
    imageIds: v.array(v.id("merchProductImages")),
  },
  handler: async (ctx, { adminToken, productId, imageIds }) => {
    await requireAdminCapability(ctx, adminToken, "merch");
    return reorderImagesImpl(ctx, { adminToken, productId, imageIds });
  },
});

export const removeImage = mutation({
  args: {
    adminToken: v.string(),
    imageId: v.id("merchProductImages"),
  },
  handler: async (ctx, { adminToken, imageId }) => {
    const { session } = await requireAdminCapability(ctx, adminToken, "merch");
    return removeImageImpl(ctx, { adminToken, imageId }, session);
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
    const { session } = await requireAdminCapability(ctx, adminToken, "merch");
    return setProductOrderableImpl(ctx, { adminToken, id, isOrderable }, session);
  },
});

// ---------------------------------------------------------------------------
// Homepage Showcase
// ---------------------------------------------------------------------------

/** Public: get products selected for the landing page showcase. */
export const getLandingShowcase = query({
  args: {},
  handler: async (ctx) => {
    return getLandingShowcaseImpl(ctx);
  },
});

export const setShowOnLanding = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("merchProducts"),
    showOnLanding: v.boolean(),
  },
  handler: async (ctx, { adminToken, id, showOnLanding }) => {
    const { session } = await requireAdminCapability(ctx, adminToken, "merch");
    return setShowOnLandingImpl(ctx, { adminToken, id, showOnLanding }, session);
  },
});

export const setLandingSortOrder = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("merchProducts"),
    landingSortOrder: v.number(),
  },
  handler: async (ctx, { adminToken, id, landingSortOrder }) => {
    const { session } = await requireAdminCapability(ctx, adminToken, "merch");
    return setLandingSortOrderImpl(ctx, { adminToken, id, landingSortOrder }, session);
  },
});

export const reorderLandingProducts = mutation({
  args: {
    adminToken: v.string(),
    ids: v.array(v.id("merchProducts")),
  },
  handler: async (ctx, { adminToken, ids }) => {
    const session = await requireAdmin(ctx, adminToken);
    return reorderLandingProductsImpl(ctx, { adminToken, ids }, session);
  },
});

export const updateLandingAutoplaySettings = mutation({
  args: {
    adminToken: v.string(),
    landingAutoplayEnabled: v.boolean(),
    landingAutoplayIntervalMs: v.number(),
  },
  handler: async (ctx, { adminToken, landingAutoplayEnabled, landingAutoplayIntervalMs }) => {
    const { session } = await requireAdminCapability(ctx, adminToken, "merch");
    return updateLandingAutoplaySettingsImpl(ctx, { adminToken, landingAutoplayEnabled, landingAutoplayIntervalMs }, session);
  },
});

// ---------------------------------------------------------------------------
// Catalog settings
// ---------------------------------------------------------------------------

export const getAdminSettings = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdminCapability(ctx, adminToken, "merch");
    return getAdminSettingsImpl(ctx, { adminToken });
  },
});

export const activateManagedCatalog = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    const { session } = await requireAdminCapability(ctx, adminToken, "merch");
    return activateManagedCatalogImpl(ctx, { adminToken }, session);
  },
});

export const setSourceMode = mutation({
  args: {
    adminToken: v.string(),
    sourceMode: v.union(v.literal("static_fallback"), v.literal("managed")),
  },
  handler: async (ctx, { adminToken, sourceMode }) => {
    const { session } = await requireAdminCapability(ctx, adminToken, "merch");
    return setSourceModeImpl(ctx, { adminToken, sourceMode }, session);
  },
});

export const getProductWithImages = query({
  args: { adminToken: v.string(), id: v.id("merchProducts") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdminCapability(ctx, adminToken, "merch");
    return getProductWithImagesImpl(ctx, { adminToken, id });
  },
});

export const getAdminPreview = query({
  args: { adminToken: v.string(), id: v.id("merchProducts") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdminCapability(ctx, adminToken, "merch");
    return getAdminPreviewImpl(ctx, { adminToken, id });
  },
});
