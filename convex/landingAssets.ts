import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireAdmin } from "./admin_auth";
import {
  LANDING_SLOT_KEYS,
  PUBLIC_SLOT_ALIASES,
  SLOT_DEFAULTS,
  buildLandingAssetStats,
  cleanDirectImageUrl,
  landingAssetRowHasImage,
  mergeLandingAssetRows,
  normalizeSlotKey,
  pickBestLandingAssetRow,
  type LandingSlotKey,
} from "./landingAssetDefinitions";
import {
  UPCOMING_EVENT_SECTION_KEY,
  buildUpcomingEventInitializationPlan,
  canActivateUpcomingEventSlide,
  isUpcomingEventSlide,
  reorderUpcomingEventSlides as reorderUpcomingEventSlideRows,
  selectPublicUpcomingEventSlides,
  sortUpcomingEventSlides,
  type UpcomingEventSlideLike,
} from "./landingUpcomingEventSlides";

declare const crypto: {
  randomUUID(): string;
};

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
  originalStorageId?: Id<"_storage">;
  webStorageId?: Id<"_storage">;
  thumbnailStorageId?: Id<"_storage">;
  mobileImageStorageId?: Id<"_storage">;
  mobileImageOriginalStorageId?: Id<"_storage">;
  mobileImageWebStorageId?: Id<"_storage">;
  mobileImageThumbnailStorageId?: Id<"_storage">;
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
  sectionKey?: string;
  slideKey?: string;
  sortOrder?: number;
  label: string;
  section?: string;
  description?: string;
  recommendedRatio?: string;
  helperText?: string;
  isRequired?: boolean;
  altText: string;
  caption?: string;
  storageId?: Id<"_storage">;
  originalStorageId?: Id<"_storage">;
  webStorageId?: Id<"_storage">;
  thumbnailStorageId?: Id<"_storage">;
  mobileImageStorageId?: Id<"_storage">;
  mobileImageOriginalStorageId?: Id<"_storage">;
  mobileImageWebStorageId?: Id<"_storage">;
  mobileImageThumbnailStorageId?: Id<"_storage">;
  imageUrl?: string;
  resolvedUrl?: string;
  images?: LandingAssetImage[];
  isActive: boolean;
  updatedAt: number;
  createdAt: number;
};

function normalizeImageSlot(value: number | undefined) {
  return value === 2 ? 2 : 1;
}

function buildStoredImages(args: {
  existingImages?: LandingAssetImage[];
  legacyStorageId?: Id<"_storage">;
  legacyAlt?: string;
  legacyCaption?: string;
  nextStorageId?: Id<"_storage">;
  originalStorageId?: Id<"_storage">;
  webStorageId?: Id<"_storage">;
  thumbnailStorageId?: Id<"_storage">;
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
      originalStorageId: args.originalStorageId,
      webStorageId: args.webStorageId,
      thumbnailStorageId: args.thumbnailStorageId,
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
          const originalUrl = (await resolveAssetUrl(ctx, image.originalStorageId)) || imageUrl;
          const webUrl = (await resolveAssetUrl(ctx, image.webStorageId)) || imageUrl;
          const thumbnailUrl = (await resolveAssetUrl(ctx, image.thumbnailStorageId)) || imageUrl;
          return {
            imageUrl,
            originalUrl,
            webUrl,
            thumbnailUrl,
            storageId: image.storageId ?? null,
            originalStorageId: image.originalStorageId ?? null,
            webStorageId: image.webStorageId ?? null,
            thumbnailStorageId: image.thumbnailStorageId ?? null,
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

const UPCOMING_EVENT_MIGRATION_KEY = "dynamic_upcoming_event_slides_v1";

function upcomingEventRowKey(row: LandingAssetRow) {
  return row.slideKey ?? row.slotKey;
}

function collectUpcomingEventRows(rows: LandingAssetRow[]) {
  const byKey = new Map<string, LandingAssetRow>();
  for (const row of rows) {
    if (!isUpcomingEventSlide(row)) continue;
    const key = upcomingEventRowKey(row);
    const current = byKey.get(key);
    const rowHasImage = landingAssetRowHasImage(row);
    const currentHasImage = landingAssetRowHasImage(current);
    if (
      !current ||
      (rowHasImage && !currentHasImage) ||
      (rowHasImage === currentHasImage && row.updatedAt > current.updatedAt)
    ) {
      byKey.set(key, row);
    }
  }
  return [...byKey.values()];
}

async function resolveUpcomingEventSlide(
  ctx: Parameters<typeof resolveAssetUrl>[0],
  row: LandingAssetRow,
): Promise<any> {
  const firstImage = [...(row.images ?? [])]
    .filter((image) => image.isActive !== false)
    .sort((left, right) => left.sortOrder - right.sortOrder)[0];
  const imageStorageId = firstImage?.storageId ?? row.storageId;
  const imageUrl =
    cleanDirectImageUrl(firstImage?.imageUrl) ||
    cleanDirectImageUrl(firstImage?.resolvedUrl) ||
    cleanDirectImageUrl(row.imageUrl) ||
    cleanDirectImageUrl(row.resolvedUrl) ||
    (await resolveAssetUrl(ctx, imageStorageId)) ||
    "";

  const originalStorageId = firstImage?.originalStorageId ?? row.originalStorageId;
  const webStorageId = firstImage?.webStorageId ?? row.webStorageId;
  const thumbnailStorageId = firstImage?.thumbnailStorageId ?? row.thumbnailStorageId;

  const originalUrl = (await resolveAssetUrl(ctx, originalStorageId)) || imageUrl;
  const webUrl = (await resolveAssetUrl(ctx, webStorageId)) || imageUrl;
  const thumbnailUrl = (await resolveAssetUrl(ctx, thumbnailStorageId)) || imageUrl;

  const mobileImageStorageId = firstImage?.mobileImageStorageId ?? row.mobileImageStorageId;
  const mobileImageUrl = mobileImageStorageId
    ? await resolveAssetUrl(ctx, mobileImageStorageId)
    : null;

  const mobileWebStorageId = firstImage?.mobileImageWebStorageId ?? row.mobileImageWebStorageId;
  const mobileWebUrl = mobileWebStorageId
    ? await resolveAssetUrl(ctx, mobileWebStorageId)
    : mobileImageUrl;

  return {
    _id: String(row._id),
    id: String(row._id),
    slotKey: row.slotKey,
    slideKey: row.slideKey ?? row.slotKey,
    sectionKey: row.sectionKey ?? UPCOMING_EVENT_SECTION_KEY,
    section: "Upcoming Event",
    label: row.label ?? "",
    description: row.description ?? "",
    altText: row.altText ?? firstImage?.alt ?? "",
    caption: row.caption ?? firstImage?.caption ?? null,
    isActive: row.isActive === true,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt ?? 0,
    updatedAt: row.updatedAt ?? row.createdAt ?? 0,
    hasImage: landingAssetRowHasImage(row),
    imageUrl,
    originalUrl,
    webUrl,
    thumbnailUrl,
    mobileImageUrl,
    mobileWebUrl,
    imageStorageId: imageStorageId ? String(imageStorageId) : null,
  };
}

async function getUpcomingEventRowOrThrow(ctx: { db: any }, id: Id<"landingImageAssets">) {
  const row = (await ctx.db.get(id)) as LandingAssetRow | null;
  if (!row || !isUpcomingEventSlide(row)) {
    throw new ConvexError("Slide Upcoming Event tidak ditemukan.");
  }
  return row;
}

export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const rows = (await ctx.db.query("landingImageAssets").collect()) as LandingAssetRow[];
    // Upcoming Event has its own bounded/indexed public query. Excluding those
    // rows avoids resolving and returning the same storage URLs twice.
    const mergedAssets = mergeLandingAssetRows(rows).filter(
      (asset) => asset.section !== "Upcoming Event",
    );

    return await Promise.all(
      mergedAssets.map(async (asset) => {
        const images = asset.isActive
          ? await buildPublicImages(ctx, asset.row, asset.defaults)
          : [];
        const imageUrl = images[0]?.imageUrl ?? null;
        const originalUrl = images[0]?.originalUrl ?? imageUrl;
        const webUrl = images[0]?.webUrl ?? imageUrl;
        const thumbnailUrl = images[0]?.thumbnailUrl ?? imageUrl;

        return {
          slotKey: asset.slotKey,
          legacySlotKey: PUBLIC_SLOT_ALIASES[asset.slotKey],
          title: asset.label,
          label: asset.label,
          section: asset.section,
          altText: asset.altText,
          caption: asset.caption ?? null,
          active: asset.isActive,
          imageUrl,
          originalUrl,
          webUrl,
          thumbnailUrl,
          storageId: asset.row?.storageId ?? null,
          originalStorageId: asset.row?.originalStorageId ?? null,
          webStorageId: asset.row?.webStorageId ?? null,
          thumbnailStorageId: asset.row?.thumbnailStorageId ?? null,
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

    const sections = await Promise.all(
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
          originalUrl: images[0]?.originalUrl ?? null,
          webUrl: images[0]?.webUrl ?? null,
          thumbnailUrl: images[0]?.thumbnailUrl ?? null,
          storageId: asset.row?.storageId ?? null,
          originalStorageId: asset.row?.originalStorageId ?? null,
          webStorageId: asset.row?.webStorageId ?? null,
          thumbnailStorageId: asset.row?.thumbnailStorageId ?? null,
          images,
          hasImage: asset.hasImage,
          sliderActive: images.length > 1,
          updatedAt: asset.row?.updatedAt ?? null,
        };
      }),
    );

    const upcomingEventRows = collectUpcomingEventRows(rows);
    const resolvedSlides = await Promise.all(
      upcomingEventRows.map((row) => resolveUpcomingEventSlide(ctx, row)),
    );
    const upcomingEventSlides = sortUpcomingEventSlides(resolvedSlides);

    return {
      sections,
      upcomingEventSlides,
    };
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

export const getUpcomingEventInitializationStatus = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const marker = await ctx.db
      .query("landingAssetMigrations")
      .withIndex("by_migrationKey", (q) => q.eq("migrationKey", UPCOMING_EVENT_MIGRATION_KEY))
      .unique();
    return { initialized: Boolean(marker) };
  },
});

export const initializeUpcomingEventSlides = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    const session = await requireAdmin(ctx, adminToken);
    const existingMarker = await ctx.db
      .query("landingAssetMigrations")
      .withIndex("by_migrationKey", (q) => q.eq("migrationKey", UPCOMING_EVENT_MIGRATION_KEY))
      .unique();
    if (existingMarker) return { ok: true, initialized: false, created: 0, patched: 0 };

    const rows = (await ctx.db.query("landingImageAssets").collect()) as LandingAssetRow[];
    const plan = buildUpcomingEventInitializationPlan(
      collectUpcomingEventRows(rows).map((row) => ({
        id: String(row._id),
        slotKey: row.slotKey,
        slideKey: row.slideKey,
        sectionKey: row.sectionKey,
        label: row.label,
        description: row.description,
        altText: row.altText,
        caption: row.caption,
        isActive: row.isActive,
        sortOrder: row.sortOrder,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        hasImage: landingAssetRowHasImage(row),
      })),
    );
    const now = Date.now();
    for (const patch of plan.toPatch) {
      const row = rows.find((candidate) => String(candidate._id) === patch.id);
      if (!row) continue;
      await ctx.db.patch(row._id, {
        sectionKey: patch.sectionKey,
        section: "Upcoming Event",
        slideKey: patch.slideKey,
        sortOrder: patch.sortOrder,
        updatedBy: session.label,
        updatedAt: now,
      });
    }
    for (const slide of plan.toCreate) {
      await ctx.db.insert("landingImageAssets", {
        slotKey: slide.slideKey,
        slideKey: slide.slideKey,
        sectionKey: slide.sectionKey,
        section: "Upcoming Event",
        label: slide.label,
        description: slide.description,
        recommendedRatio: "16:7",
        helperText: "Upload banner landscape untuk carousel Upcoming Event.",
        isRequired: false,
        altText: slide.altText,
        caption: slide.caption,
        isActive: true,
        sortOrder: slide.sortOrder,
        updatedBy: session.label,
        createdAt: now,
        updatedAt: now,
      });
    }
    await ctx.db.insert("landingAssetMigrations", {
      migrationKey: UPCOMING_EVENT_MIGRATION_KEY,
      completedAt: now,
      completedBy: session.label,
    });
    return {
      ok: true,
      initialized: true,
      created: plan.toCreate.length,
      patched: plan.toPatch.length,
    };
  },
});

export const listUpcomingEventAdmin = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const rows = collectUpcomingEventRows(
      (await ctx.db.query("landingImageAssets").collect()) as LandingAssetRow[],
    );
    const resolved = await Promise.all(rows.map((row) => resolveUpcomingEventSlide(ctx, row)));
    return sortUpcomingEventSlides(resolved);
  },
});

export const listUpcomingEventPublic = query({
  args: {},
  handler: async (ctx) => {
    const indexedRows = (await ctx.db
      .query("landingImageAssets")
      .withIndex("by_sectionKey", (q) => q.eq("sectionKey", UPCOMING_EVENT_SECTION_KEY))
      .take(16)) as LandingAssetRow[];
    const rows = indexedRows.length
      ? collectUpcomingEventRows(indexedRows)
      : collectUpcomingEventRows(
          (await ctx.db.query("landingImageAssets").take(16)) as LandingAssetRow[],
        );
    const resolved = await Promise.all(rows.map((row) => resolveUpcomingEventSlide(ctx, row)));
    return selectPublicUpcomingEventSlides(resolved).map((slide) => ({
      id: slide.id,
      slideKey: slide.slideKey,
      label: slide.label,
      description: slide.description ?? "",
      altText: slide.altText,
      caption: slide.caption ?? null,
      imageUrl: slide.imageUrl,
      webUrl: slide.webUrl,
      originalUrl: slide.originalUrl,
      thumbnailUrl: slide.thumbnailUrl,
      mobileImageUrl: slide.mobileImageUrl,
      mobileWebUrl: slide.mobileWebUrl,
      sortOrder: slide.sortOrder ?? 0,
      createdAt: slide.createdAt,
      updatedAt: slide.updatedAt,
    }));
  },
});

export const createUpcomingEventSlide = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    const session = await requireAdmin(ctx, adminToken);
    const rows = collectUpcomingEventRows(
      (await ctx.db.query("landingImageAssets").collect()) as LandingAssetRow[],
    );
    const nextSortOrder =
      rows.reduce((highest, row) => Math.max(highest, row.sortOrder ?? -1), -1) + 1;
    const slideKey = `upcoming_event_${crypto.randomUUID()}`;
    const now = Date.now();
    const id = await ctx.db.insert("landingImageAssets", {
      slotKey: slideKey,
      slideKey,
      sectionKey: UPCOMING_EVENT_SECTION_KEY,
      section: "Upcoming Event",
      label: "",
      description: "",
      recommendedRatio: "16:7",
      helperText: "Upload banner landscape untuk carousel Upcoming Event.",
      isRequired: false,
      altText: "",
      isActive: false,
      sortOrder: nextSortOrder,
      updatedBy: session.label,
      createdAt: now,
      updatedAt: now,
    });
    return { ok: true, id: String(id), slideKey, sortOrder: nextSortOrder };
  },
});

export const updateUpcomingEventSlide = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("landingImageAssets"),
    label: v.string(),
    description: v.optional(v.string()),
    altText: v.string(),
    caption: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    await getUpcomingEventRowOrThrow(ctx, args.id);
    await ctx.db.patch(args.id, {
      label: cleanText(args.label, 80),
      description: cleanText(args.description ?? "", 240),
      altText: cleanText(args.altText, 160),
      caption: cleanText(args.caption ?? "", 160) || undefined,
      updatedBy: session.label,
      updatedAt: Date.now(),
    });
    return { ok: true, id: String(args.id), action: "updated" };
  },
});

export const setUpcomingEventSlideImage = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("landingImageAssets"),
    storageId: v.id("_storage"),
    originalStorageId: v.optional(v.id("_storage")),
    webStorageId: v.optional(v.id("_storage")),
    thumbnailStorageId: v.optional(v.id("_storage")),
    originalSize: v.optional(v.number()),
    optimizedSize: v.optional(v.number()),
    contentType: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const row = await getUpcomingEventRowOrThrow(ctx, args.id);
    const now = Date.now();
    const prevStorageId = row.storageId;

    await ctx.db.patch(args.id, {
      storageId: args.storageId,
      originalStorageId: args.originalStorageId ?? args.storageId,
      webStorageId: args.webStorageId ?? args.storageId,
      thumbnailStorageId: args.thumbnailStorageId,
      images: [
        {
          storageId: args.storageId,
          originalStorageId: args.originalStorageId ?? args.storageId,
          webStorageId: args.webStorageId ?? args.storageId,
          thumbnailStorageId: args.thumbnailStorageId,
          alt: row.altText,
          caption: row.caption,
          sortOrder: 1,
          isActive: true,
          createdAt: row.images?.[0]?.createdAt ?? now,
          updatedAt: now,
        },
      ],
      updatedBy: session.label ?? "Admin",
      updatedAt: now,
    });

    if (prevStorageId && prevStorageId !== args.storageId) {
      await ctx.db.insert("storageAuditHistory", {
        previousStorageId: prevStorageId,
        newStorageId: args.storageId,
        replacedBy: session.label ?? "Admin",
        replacedAt: now,
        originalSize: args.originalSize,
        optimizedSize: args.optimizedSize,
        contentType: args.contentType,
        documentId: String(args.id),
        table: "landingImageAssets",
        field: "storageId",
        slotKey: row.slotKey,
      });
    }

    return { ok: true, id: String(args.id), action: "image_updated" };
  },
});

export const setUpcomingEventSlideActive = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("landingImageAssets"),
    isActive: v.boolean(),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const row = await getUpcomingEventRowOrThrow(ctx, args.id);
    if (args.isActive) {
      const validation = canActivateUpcomingEventSlide({
        label: row.label,
        altText: row.altText,
        hasImage: landingAssetRowHasImage(row),
      });
      if (!validation.ok) throw new ConvexError(validation.reason);
    }
    await ctx.db.patch(args.id, {
      isActive: args.isActive,
      updatedBy: session.label,
      updatedAt: Date.now(),
    });
    return {
      ok: true,
      id: String(args.id),
      action: args.isActive ? "activated" : "deactivated",
    };
  },
});

export const deleteUpcomingEventSlide = mutation({
  args: { adminToken: v.string(), id: v.id("landingImageAssets") },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    await getUpcomingEventRowOrThrow(ctx, args.id);
    // Deliberately keep the storage blob. There is no proven orphan cleanup
    // flow for Landing Assets, and another record may still reference it.
    await ctx.db.delete(args.id);
    return { ok: true, id: String(args.id), action: "deleted" };
  },
});

export const reorderUpcomingEventSlides = mutation({
  args: { adminToken: v.string(), ids: v.array(v.id("landingImageAssets")) },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const rows = collectUpcomingEventRows(
      (await ctx.db.query("landingImageAssets").collect()) as LandingAssetRow[],
    );
    const currentIds = rows.map((row) => String(row._id));
    const requestedIds = args.ids.map(String);
    if (
      requestedIds.length !== currentIds.length ||
      new Set(requestedIds).size !== currentIds.length ||
      requestedIds.some((id) => !currentIds.includes(id))
    ) {
      throw new ConvexError("Urutan slide sudah berubah. Muat ulang lalu coba lagi.");
    }
    const reordered = reorderUpcomingEventSlideRows(
      rows.map((row) => ({
        id: String(row._id),
        slotKey: row.slotKey,
        slideKey: row.slideKey,
        sectionKey: row.sectionKey,
        label: row.label,
        altText: row.altText,
        isActive: row.isActive,
        sortOrder: row.sortOrder,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        hasImage: landingAssetRowHasImage(row),
      })),
      requestedIds,
    );
    const now = Date.now();
    for (const slide of reordered) {
      const row = rows.find((candidate) => String(candidate._id) === slide.id);
      if (!row) throw new ConvexError("Slide Upcoming Event tidak ditemukan.");
      await ctx.db.patch(row._id, {
        sortOrder: slide.sortOrder,
        updatedBy: session.label,
        updatedAt: now,
      });
    }
    return { ok: true, action: "reordered", ids: requestedIds };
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
    originalStorageId: v.optional(v.id("_storage")),
    webStorageId: v.optional(v.id("_storage")),
    thumbnailStorageId: v.optional(v.id("_storage")),
    imageSlot: v.optional(v.number()),
    originalSize: v.optional(v.number()),
    optimizedSize: v.optional(v.number()),
    contentType: v.optional(v.string()),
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
      .reduce<
        LandingAssetRow | undefined
      >((current, row) => pickBestLandingAssetRow(current, row, slotKey), undefined);
    const now = Date.now();
    const images = buildStoredImages({
      existingImages: existing?.images as LandingAssetImage[] | undefined,
      legacyStorageId: existing?.storageId,
      legacyAlt: existing?.altText,
      legacyCaption: existing?.caption,
      nextStorageId: args.storageId,
      originalStorageId: args.originalStorageId,
      webStorageId: args.webStorageId,
      thumbnailStorageId: args.thumbnailStorageId,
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
      updatedBy: session.label ?? "Admin",
      updatedAt: now,
      images,
      ...(args.storageId && imageSlot === 1 ? { storageId: args.storageId } : {}),
      ...(images[0]?.storageId ? { storageId: images[0].storageId } : {}),
      ...(args.originalStorageId && imageSlot === 1
        ? { originalStorageId: args.originalStorageId }
        : {}),
      ...(args.webStorageId && imageSlot === 1 ? { webStorageId: args.webStorageId } : {}),
      ...(args.thumbnailStorageId && imageSlot === 1
        ? { thumbnailStorageId: args.thumbnailStorageId }
        : {}),
    };

    if (existing) {
      const replacedImage =
        args.storageId && imageSlot === 1
          ? existing.storageId
          : (existing.images as LandingAssetImage[] | undefined)?.find(
              (image) => image.sortOrder === imageSlot,
            )?.storageId;

      await ctx.db.patch(existing._id, patch);

      if (args.storageId && replacedImage && replacedImage !== args.storageId) {
        await ctx.db.insert("storageAuditHistory", {
          previousStorageId: replacedImage,
          newStorageId: args.storageId,
          replacedBy: session.label ?? "Admin",
          replacedAt: now,
          originalSize: args.originalSize,
          optimizedSize: args.optimizedSize,
          contentType: args.contentType,
          documentId: String(existing._id),
          table: "landingImageAssets",
          field: imageSlot === 2 ? "images[1].storageId" : "storageId",
          slotKey,
        });
      }
      return { id: String(existing._id) };
    }

    const id = await ctx.db.insert("landingImageAssets", {
      createdAt: now,
      ...patch,
    });

    if (args.storageId) {
      await ctx.db.insert("storageAuditHistory", {
        newStorageId: args.storageId,
        replacedBy: session.label ?? "Admin",
        replacedAt: now,
        originalSize: args.originalSize,
        optimizedSize: args.optimizedSize,
        contentType: args.contentType,
        documentId: String(id),
        table: "landingImageAssets",
        field: imageSlot === 2 ? "images[1].storageId" : "storageId",
        slotKey,
      });
    }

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
      .reduce<
        LandingAssetRow | undefined
      >((current, row) => pickBestLandingAssetRow(current, row, slotKey), undefined);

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
