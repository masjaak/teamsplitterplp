import type { Id } from "./_generated/dataModel";
import {
  cleanDirectImageUrl,
  SLOT_DEFAULTS,
  type LandingSlotKey,
} from "./landingAssetDefinitions";
import type { LandingAssetImage, LandingAssetRow } from "./landingAssetTypes";

export function normalizeImageSlot(value: number | undefined) {
  return value === 2 ? 2 : 1;
}

export function buildStoredImages(args: {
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
      uploadedAt: args.now,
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

export async function resolveAssetUrl(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: { storage: { getUrl: (storageId: any) => Promise<string | null> } },
  storageId?: unknown,
) {
  return storageId ? await ctx.storage.getUrl(storageId) : null;
}

export async function buildPublicImages(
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
            uploadedAt: image.uploadedAt ?? null,
          };
        }),
    )
  ).filter((image) => image.imageUrl);
}
