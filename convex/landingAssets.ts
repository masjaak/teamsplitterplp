import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireAdmin } from "./admin_auth";
import {
  LANDING_SLOT_KEYS,
  PUBLIC_SLOT_ALIASES,
  SLOT_DEFAULTS,
  UPCOMING_EVENT_SLOT_KEYS,
  buildLandingAssetStats,
  cleanDirectImageUrl,
  mergeLandingAssetRows,
  normalizeSlotKey,
  pickBestLandingAssetRow,
  type LandingSlotKey,
} from "./landingAssetDefinitions";

export { LANDING_SLOT_KEYS, normalizeSlotKey };

function assertSlotKey(slotKey: string): asserts slotKey is LandingSlotKey {
  if (!LANDING_SLOT_KEYS.includes(slotKey as LandingSlotKey)) {
    throw new ConvexError("Slot landing tidak valid.");
  }
}

function cleanText(value: string, maxLength: number) {
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

type LandingAssetImage = {
  storageId: Id<"_storage">;
  imageUrl?: string;
  resolvedUrl?: string;
  alt?: string;
  caption?: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
};

type LandingAssetRow = {
  _id: Id<"landingImageAssets">;
  slotKey: string;
  label: string;
  section?: string;
  description?: string;
  recommendedRatio?: string;
  helperText?: string;
  isRequired?: boolean;
  altText: string;
  caption?: string;
  storageId?: Id<"_storage">;
  imageUrl?: string;
  resolvedUrl?: string;
  images?: LandingAssetImage[];
  isActive: boolean;
  updatedAt: number;
  createdAt: number;
};

const IS_DEV_RUNTIME = process.env.NODE_ENV !== "production";

if (IS_DEV_RUNTIME) {
  const missingUpcomingDefaults = UPCOMING_EVENT_SLOT_KEYS.filter(
    (slotKey) => !LANDING_SLOT_KEYS.includes(slotKey),
  );
  if (missingUpcomingDefaults.length > 0) {
    console.warn("[landing-assets] missing required upcoming event defaults", {
      missingUpcomingDefaults,
      slotKeys: LANDING_SLOT_KEYS,
    });
  }
}

function normalizeImageSlot(value: number | undefined) {
  return value === 2 ? 2 : 1;
}

function buildStoredImages(args: {
  existingImages?: LandingAssetImage[];
  legacyStorageId?: Id<"_storage">;
  legacyAlt?: string;
  legacyCaption?: string;
  nextStorageId?: Id<"_storage">;
  imageSlot: 1 | 2;
  altText: string;
  caption?: string;
  now: number;
}) {
  const byOrder = new Map<number, LandingAssetImage>();
  if (args.legacyStorageId) {
    byOrder.set(1, {
      storageId: args.legacyStorageId,
      alt: args.legacyAlt,
      caption: args.legacyCaption,
      sortOrder: 1,
      isActive: true,
      createdAt: args.now,
      updatedAt: args.now,
    });
  }
  for (const image of args.existingImages ?? []) {
    if (image.sortOrder === 1 || image.sortOrder === 2) byOrder.set(image.sortOrder, image);
  }
  if (args.nextStorageId) {
    const previous = byOrder.get(args.imageSlot);
    byOrder.set(args.imageSlot, {
      storageId: args.nextStorageId,
      alt: args.altText,
      caption: args.caption,
      sortOrder: args.imageSlot,
      isActive: true,
      createdAt: previous?.createdAt ?? args.now,
      updatedAt: args.now,
    });
  } else if (byOrder.has(args.imageSlot)) {
    const previous = byOrder.get(args.imageSlot)!;
    byOrder.set(args.imageSlot, {
      ...previous,
      alt: args.altText,
      caption: args.caption,
      updatedAt: args.now,
    });
  }
  return [...byOrder.values()]
    .filter((image) => image.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .slice(0, 2);
}

async function resolveAssetUrl(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: { storage: { getUrl: (storageId: any) => Promise<string | null> } },
  storageId?: unknown,
) {
  return storageId ? await ctx.storage.getUrl(storageId) : null;
}

async function buildPublicImages(
  ctx: Parameters<typeof resolveAssetUrl>[0],
  row: LandingAssetRow | undefined,
  defaults: (typeof SLOT_DEFAULTS)[LandingSlotKey],
) {
  const rawImages = row?.images?.length
    ? row.images
    : row?.storageId || row?.imageUrl || row?.resolvedUrl
      ? [
          {
            storageId: row.storageId,
            imageUrl: row.imageUrl,
            resolvedUrl: row.resolvedUrl,
            alt: row.altText,
            caption: row.caption,
            sortOrder: 1,
            isActive: true,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
          } as LandingAssetImage,
        ]
      : [];

  return (
    await Promise.all(
      rawImages
        .filter((image) => image.isActive !== false)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .slice(0, 2)
        .map(async (image) => {
          const imageUrl =
            cleanDirectImageUrl(image.imageUrl) ||
            cleanDirectImageUrl(image.resolvedUrl) ||
            (await resolveAssetUrl(ctx, image.storageId));
          return {
            imageUrl,
            altText: image.alt || row?.altText || defaults.altText,
            caption: image.caption ?? row?.caption ?? null,
            sortOrder: image.sortOrder,
            isActive: image.isActive !== false,
            updatedAt: image.updatedAt,
          };
        }),
    )
  ).filter((image) => image.imageUrl);
}

export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const rows = (await ctx.db.query("landingImageAssets").collect()) as LandingAssetRow[];
    const mergedAssets = mergeLandingAssetRows(rows);

    return await Promise.all(
      mergedAssets.map(async (asset) => {
        const images = asset.isActive ? await buildPublicImages(ctx, asset.row, asset.defaults) : [];
        return {
          slotKey: asset.slotKey,
          legacySlotKey: PUBLIC_SLOT_ALIASES[asset.slotKey],
          title: asset.label,
          label: asset.label,
          section: asset.section,
          altText: asset.altText,
          caption: asset.caption ?? null,
          active: asset.isActive,
          imageUrl: images[0]?.imageUrl ?? null,
          images,
          updatedAt: asset.row?.updatedAt ?? null,
        };
      }),
    );
  },
});

export const listAdmin = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const rows = (await ctx.db.query("landingImageAssets").collect()) as LandingAssetRow[];
    const mergedAssets = mergeLandingAssetRows(rows);

    const result = await Promise.all(
      mergedAssets.map(async (asset) => {
        const images = await buildPublicImages(ctx, asset.row, asset.defaults);
        return {
          _id: asset.row ? String(asset.row._id) : null,
          slotKey: asset.slotKey,
          title: asset.label,
          label: asset.label,
          section: asset.section,
          description: asset.description,
          recommendedRatio: asset.recommendedRatio,
          helperText: asset.helperText,
          isRequired: asset.isRequired,
          altText: asset.altText,
          caption: asset.caption,
          isActive: asset.isActive,
          imageUrl: images[0]?.imageUrl ?? null,
          images,
          hasImage: asset.hasImage,
          sliderActive: images.length > 1,
          updatedAt: asset.row?.updatedAt ?? null,
        };
      }),
    );

    if (IS_DEV_RUNTIME) {
      const hasUpcomingSection = result.some((asset) => asset.section === "Upcoming Event");
      if (result.length < LANDING_SLOT_KEYS.length || !hasUpcomingSection) {
        console.warn("[landing-assets] listAdmin merged result drift", {
          slotCount: result.length,
          expectedSlotCount: LANDING_SLOT_KEYS.length,
          slotKeys: result.map((asset) => asset.slotKey),
          hasUpcomingSection,
        });
      }
    }

    return result;
  },
});

export const health = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const rows = (await ctx.db.query("landingImageAssets").collect()) as LandingAssetRow[];
    return buildLandingAssetStats(rows);
  },
});

export const generateUploadUrl = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    return await ctx.storage.generateUploadUrl();
  },
});

export const upsert = mutation({
  args: {
    adminToken: v.string(),
    slotKey: v.string(),
    label: v.string(),
    description: v.optional(v.string()),
    altText: v.string(),
    caption: v.optional(v.string()),
    isActive: v.boolean(),
    storageId: v.optional(v.id("_storage")),
    imageSlot: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const slotKey = normalizeSlotKey(args.slotKey);
    assertSlotKey(slotKey);
    const defaults = SLOT_DEFAULTS[slotKey];
    const label = cleanText(args.label, 56);
    const description = args.description ? cleanText(args.description, 160) : defaults.description;
    const altText = cleanText(args.altText, 120);
    const caption = args.caption ? cleanText(args.caption, 120) : undefined;
    const imageSlot = normalizeImageSlot(args.imageSlot);

    if (!label) throw new ConvexError("Label slot wajib diisi.");
    if (!altText) throw new ConvexError("Alt text wajib diisi.");

    const rows = (await ctx.db.query("landingImageAssets").collect()) as LandingAssetRow[];
    const existing = rows
      .filter((row) => normalizeSlotKey(row.slotKey) === slotKey)
      .reduce<LandingAssetRow | undefined>(
        (current, row) => pickBestLandingAssetRow(current, row, slotKey),
        undefined,
      );
    const now = Date.now();
    const images = buildStoredImages({
      existingImages: existing?.images as LandingAssetImage[] | undefined,
      legacyStorageId: existing?.storageId,
      legacyAlt: existing?.altText,
      legacyCaption: existing?.caption,
      nextStorageId: args.storageId,
      imageSlot,
      altText,
      caption,
      now,
    });
    const patch = {
      slotKey,
      label,
      section: defaults.section,
      description,
      recommendedRatio: defaults.recommendedRatio,
      helperText: defaults.helperText,
      isRequired: defaults.isRequired,
      altText,
      caption,
      isActive: args.isActive,
      updatedBy: session.label,
      updatedAt: now,
      images,
      ...(args.storageId && imageSlot === 1 ? { storageId: args.storageId } : {}),
      ...(images[0]?.storageId ? { storageId: images[0].storageId } : {}),
    };

    if (existing) {
      const replacedImage =
        args.storageId && imageSlot === 1
          ? existing.storageId
          : (existing.images as LandingAssetImage[] | undefined)?.find(
              (image) => image.sortOrder === imageSlot,
            )?.storageId;
      if (args.storageId && replacedImage && replacedImage !== args.storageId) {
        try {
          await ctx.storage.delete(replacedImage);
        } catch {
          // Best effort; old file may already be gone.
        }
      }
      await ctx.db.patch(existing._id, patch);
      return { id: String(existing._id) };
    }

    const id = await ctx.db.insert("landingImageAssets", {
      createdAt: now,
      ...patch,
    });
    return { id: String(id) };
  },
});

export const removeImage = mutation({
  args: {
    adminToken: v.string(),
    slotKey: v.string(),
    imageSlot: v.optional(v.number()),
  },
  handler: async (ctx, { adminToken, slotKey: rawSlotKey, imageSlot: rawImageSlot }) => {
    const session = await requireAdmin(ctx, adminToken);
    const slotKey = normalizeSlotKey(rawSlotKey);
    assertSlotKey(slotKey);
    const rows = (await ctx.db.query("landingImageAssets").collect()) as LandingAssetRow[];
    const existing = rows
      .filter((row) => normalizeSlotKey(row.slotKey) === slotKey)
      .reduce<LandingAssetRow | undefined>(
        (current, row) => pickBestLandingAssetRow(current, row, slotKey),
        undefined,
      );

    if (!existing) return { removed: false };
    const imageSlot = rawImageSlot === undefined ? undefined : normalizeImageSlot(rawImageSlot);
    const existingImages = (existing.images as LandingAssetImage[] | undefined) ?? [];
    const targets = imageSlot
      ? existingImages.filter((image) => image.sortOrder === imageSlot)
      : [
          ...existingImages,
          ...(existing.storageId ? [{ storageId: existing.storageId } as LandingAssetImage] : []),
        ];
    for (const image of targets) {
      try {
        await ctx.storage.delete(image.storageId);
      } catch {
        // Best effort; metadata still gets cleared.
      }
    }
    if (imageSlot === 2) {
      await ctx.db.patch(existing._id, {
        images: existingImages.filter((image) => image.sortOrder !== 2),
        updatedBy: session.label,
        updatedAt: Date.now(),
      });
      return { removed: targets.length > 0 };
    }
    await ctx.db.patch(existing._id, {
      storageId: undefined,
      images: undefined,
      isActive: false,
      updatedBy: session.label,
      updatedAt: Date.now(),
    });
    return { removed: true };
  },
});
