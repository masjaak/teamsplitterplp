import { mutation, query } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { requireAdmin } from "./admin_auth";

// Expose active landing assets metadata for the migration script
export const getActiveMigrationAssets = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);

    const landingAssets = await ctx.db.query("landingImageAssets").collect();
    const communitySettings = await ctx.db.query("communitySettings").collect();

    return {
      landingAssets: landingAssets.filter((a) => a.isActive),
      communitySettings: communitySettings[0] || null,
    };
  },
});

export const migrateLandingAssetRow = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("landingImageAssets"),
    originalStorageId: v.id("_storage"),
    webStorageId: v.id("_storage"),
    thumbnailStorageId: v.id("_storage"),
    originalSize: v.number(),
    optimizedSize: v.number(),
    contentType: v.string(),
    imageSlot: v.optional(v.number()), // if it is a nested image
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const row = await ctx.db.get(args.id);
    if (!row) throw new ConvexError("Document not found");

    const now = Date.now();
    const slotKey = row.slotKey;

    if (args.imageSlot === 2) {
      // Nested image slot 2
      const images = (row.images || []).map((img) => {
        if (img.sortOrder === 2) {
          return {
            ...img,
            storageId: args.webStorageId, // compatible fallback
            originalStorageId: args.originalStorageId,
            webStorageId: args.webStorageId,
            thumbnailStorageId: args.thumbnailStorageId,
            updatedAt: now,
          };
        }
        return img;
      });

      const prevStorageId = row.images?.find((img) => img.sortOrder === 2)?.storageId;

      await ctx.db.patch(args.id, {
        images,
        updatedAt: now,
        updatedBy: session.label ?? "Admin",
      });

      if (prevStorageId && prevStorageId !== args.webStorageId) {
        await ctx.db.insert("storageAuditHistory", {
          previousStorageId: prevStorageId,
          newStorageId: args.webStorageId,
          replacedBy: session.label ?? "Admin",
          replacedAt: now,
          originalSize: args.originalSize,
          optimizedSize: args.optimizedSize,
          contentType: args.contentType,
          documentId: String(args.id),
          table: "landingImageAssets",
          field: "images[1].storageId",
          slotKey,
        });
      }
    } else {
      // Main slot (storageId / images[0])
      const prevStorageId = row.storageId;
      const images = (row.images || []).map((img) => {
        if (img.sortOrder === 1) {
          return {
            ...img,
            storageId: args.webStorageId,
            originalStorageId: args.originalStorageId,
            webStorageId: args.webStorageId,
            thumbnailStorageId: args.thumbnailStorageId,
            updatedAt: now,
          };
        }
        return img;
      });

      await ctx.db.patch(args.id, {
        storageId: args.webStorageId,
        originalStorageId: args.originalStorageId,
        webStorageId: args.webStorageId,
        thumbnailStorageId: args.thumbnailStorageId,
        images:
          images.length > 0
            ? images
            : [
                {
                  storageId: args.webStorageId,
                  originalStorageId: args.originalStorageId,
                  webStorageId: args.webStorageId,
                  thumbnailStorageId: args.thumbnailStorageId,
                  alt: row.altText,
                  caption: row.caption,
                  sortOrder: 1,
                  isActive: true,
                  createdAt: now,
                  updatedAt: now,
                },
              ],
        updatedAt: now,
        updatedBy: session.label ?? "Admin",
      });

      if (prevStorageId && prevStorageId !== args.webStorageId) {
        await ctx.db.insert("storageAuditHistory", {
          previousStorageId: prevStorageId,
          newStorageId: args.webStorageId,
          replacedBy: session.label ?? "Admin",
          replacedAt: now,
          originalSize: args.originalSize,
          optimizedSize: args.optimizedSize,
          contentType: args.contentType,
          documentId: String(args.id),
          table: "landingImageAssets",
          field: "storageId",
          slotKey,
        });
      }
    }

    return { ok: true };
  },
});

export const migrateCommunityHero = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("communitySettings"),
    originalStorageId: v.id("_storage"),
    webStorageId: v.id("_storage"),
    thumbnailStorageId: v.id("_storage"),
    originalSize: v.number(),
    optimizedSize: v.number(),
    contentType: v.string(),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const settings = await ctx.db.get(args.id);
    if (!settings) throw new ConvexError("Community Settings not found");

    const prevStorageId = settings.heroImageStorageId;
    const now = Date.now();

    await ctx.db.patch(args.id, {
      heroImageStorageId: args.webStorageId,
      heroImageOriginalStorageId: args.originalStorageId,
      heroImageWebStorageId: args.webStorageId,
      heroImageThumbnailStorageId: args.thumbnailStorageId,
      updatedAt: now,
    });

    if (prevStorageId && prevStorageId !== args.webStorageId) {
      await ctx.db.insert("storageAuditHistory", {
        previousStorageId: prevStorageId,
        newStorageId: args.webStorageId,
        replacedBy: session.label ?? "Admin",
        replacedAt: now,
        originalSize: args.originalSize,
        optimizedSize: args.optimizedSize,
        contentType: args.contentType,
        documentId: String(args.id),
        table: "communitySettings",
        field: "heroImageStorageId",
      });
    }

    return { ok: true };
  },
});

export const migrateCommunityChampion = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("communitySettings"),
    originalStorageId: v.id("_storage"),
    webStorageId: v.id("_storage"),
    thumbnailStorageId: v.id("_storage"),
    originalSize: v.number(),
    optimizedSize: v.number(),
    contentType: v.string(),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const settings = await ctx.db.get(args.id);
    if (!settings) throw new ConvexError("Community Settings not found");

    const prevStorageId = settings.championPhotoStorageId;
    const now = Date.now();

    await ctx.db.patch(args.id, {
      championPhotoStorageId: args.webStorageId,
      championPhotoOriginalStorageId: args.originalStorageId,
      championPhotoWebStorageId: args.webStorageId,
      championPhotoThumbnailStorageId: args.thumbnailStorageId,
      updatedAt: now,
    });

    if (prevStorageId && prevStorageId !== args.webStorageId) {
      await ctx.db.insert("storageAuditHistory", {
        previousStorageId: prevStorageId,
        newStorageId: args.webStorageId,
        replacedBy: session.label ?? "Admin",
        replacedAt: now,
        originalSize: args.originalSize,
        optimizedSize: args.optimizedSize,
        contentType: args.contentType,
        documentId: String(args.id),
        table: "communitySettings",
        field: "championPhotoStorageId",
      });
    }

    return { ok: true };
  },
});

export const migrateCommunityUpcomingEvent = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("communitySettings"),
    eventId: v.string(),
    isMobile: v.boolean(),
    originalStorageId: v.id("_storage"),
    webStorageId: v.id("_storage"),
    thumbnailStorageId: v.id("_storage"),
    originalSize: v.number(),
    optimizedSize: v.number(),
    contentType: v.string(),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const settings = await ctx.db.get(args.id);
    if (!settings) throw new ConvexError("Community Settings not found");

    const now = Date.now();
    let prevStorageId: any = undefined;

    const upcomingEvents = (settings.upcomingEvents || []).map((event) => {
      if (event.id === args.eventId) {
        if (args.isMobile) {
          prevStorageId = event.mobileImageStorageId;
          return {
            ...event,
            mobileImageStorageId: args.webStorageId,
            mobileImageOriginalStorageId: args.originalStorageId,
            mobileImageWebStorageId: args.webStorageId,
            mobileImageThumbnailStorageId: args.thumbnailStorageId,
            updatedAt: now,
          };
        } else {
          prevStorageId = event.imageStorageId;
          return {
            ...event,
            imageStorageId: args.webStorageId,
            imageOriginalStorageId: args.originalStorageId,
            imageWebStorageId: args.webStorageId,
            imageThumbnailStorageId: args.thumbnailStorageId,
            updatedAt: now,
          };
        }
      }
      return event;
    });

    await ctx.db.patch(args.id, {
      upcomingEvents,
      updatedAt: now,
    });

    if (prevStorageId && prevStorageId !== args.webStorageId) {
      await ctx.db.insert("storageAuditHistory", {
        previousStorageId: prevStorageId,
        newStorageId: args.webStorageId,
        replacedBy: session.label ?? "Admin",
        replacedAt: now,
        originalSize: args.originalSize,
        optimizedSize: args.optimizedSize,
        contentType: args.contentType,
        documentId: String(args.id),
        table: "communitySettings",
        field: args.isMobile
          ? `upcomingEvents[${args.eventId}].mobileImageStorageId`
          : `upcomingEvents[${args.eventId}].imageStorageId`,
      });
    }

    return { ok: true };
  },
});

export const migrateCommunityShowcase = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("communitySettings"),
    showcaseId: v.string(),
    isMobile: v.boolean(),
    originalStorageId: v.id("_storage"),
    webStorageId: v.id("_storage"),
    thumbnailStorageId: v.id("_storage"),
    originalSize: v.number(),
    optimizedSize: v.number(),
    contentType: v.string(),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const settings = await ctx.db.get(args.id);
    if (!settings) throw new ConvexError("Community Settings not found");

    const now = Date.now();
    let prevStorageId: any = undefined;

    const championShowcases = (settings.championShowcases || []).map((showcase) => {
      if (showcase.id === args.showcaseId) {
        if (args.isMobile) {
          prevStorageId = showcase.mobileImageStorageId;
          return {
            ...showcase,
            mobileImageStorageId: args.webStorageId,
            mobileImageOriginalStorageId: args.originalStorageId,
            mobileImageWebStorageId: args.webStorageId,
            mobileImageThumbnailStorageId: args.thumbnailStorageId,
            updatedAt: now,
          };
        } else {
          prevStorageId = showcase.imageStorageId;
          return {
            ...showcase,
            imageStorageId: args.webStorageId,
            imageOriginalStorageId: args.originalStorageId,
            imageWebStorageId: args.webStorageId,
            imageThumbnailStorageId: args.thumbnailStorageId,
            updatedAt: now,
          };
        }
      }
      return showcase;
    });

    await ctx.db.patch(args.id, {
      championShowcases,
      updatedAt: now,
    });

    if (prevStorageId && prevStorageId !== args.webStorageId) {
      await ctx.db.insert("storageAuditHistory", {
        previousStorageId: prevStorageId,
        newStorageId: args.webStorageId,
        replacedBy: session.label ?? "Admin",
        replacedAt: now,
        originalSize: args.originalSize,
        optimizedSize: args.optimizedSize,
        contentType: args.contentType,
        documentId: String(args.id),
        table: "communitySettings",
        field: args.isMobile
          ? `championShowcases[${args.showcaseId}].mobileImageStorageId`
          : `championShowcases[${args.showcaseId}].imageStorageId`,
      });
    }

    return { ok: true };
  },
});

export const createTempSession = mutation({
  args: { secret: v.string() },
  handler: async (ctx, args) => {
    if (args.secret !== "super-secret-migration-passphrase-123") {
      throw new ConvexError("Unauthorized");
    }
    const now = Date.now();
    const existing = await ctx.db
      .query("adminSessions")
      .withIndex("by_token", (q) => q.eq("token", "asset-migration-temp-token-xyz"))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        expiresAt: now + 3600000,
      });
    } else {
      await ctx.db.insert("adminSessions", {
        token: "asset-migration-temp-token-xyz",
        expiresAt: now + 3600000,
        createdAt: now,
        label: "Asset Migration Script",
      });
    }
    return { ok: true };
  },
});

export const deleteTempSession = mutation({
  args: { secret: v.string() },
  handler: async (ctx, args) => {
    if (args.secret !== "super-secret-migration-passphrase-123") {
      throw new ConvexError("Unauthorized");
    }
    const session = await ctx.db
      .query("adminSessions")
      .withIndex("by_token", (q) => q.eq("token", "asset-migration-temp-token-xyz"))
      .first();
    if (session) {
      await ctx.db.delete(session._id);
    }
    return { ok: true };
  },
});

export const generateUploadUrl = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    return await ctx.storage.generateUploadUrl();
  },
});
