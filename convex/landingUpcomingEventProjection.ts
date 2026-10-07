import { ConvexError } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  cleanDirectImageUrl,
  landingAssetRowHasImage,
} from "./landingAssetDefinitions";
import type { LandingAssetRow } from "./landingAssetTypes";
import { resolveAssetUrl } from "./landingAssetImageProjection";
import {
  UPCOMING_EVENT_SECTION_KEY,
  isUpcomingEventSlide,
  type UpcomingEventSlideLike,
} from "./landingUpcomingEventSlides";

function upcomingEventRowKey(row: LandingAssetRow) {
  return row.slideKey ?? row.slotKey;
}

export function collectUpcomingEventRows(rows: LandingAssetRow[]) {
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

type ResolvedUpcomingEventSlide = Omit<UpcomingEventSlideLike, "id"> & {
  _id: Id<"landingImageAssets">;
  id: Id<"landingImageAssets">;
  imageStorageId: Id<"_storage"> | null;
};

export async function resolveUpcomingEventSlide(
  ctx: Parameters<typeof resolveAssetUrl>[0],
  row: LandingAssetRow,
): Promise<ResolvedUpcomingEventSlide> {
  const activeImages = [...(row.images ?? [])]
    .filter((image) => image.isActive !== false)
    .sort((left, right) => left.sortOrder - right.sortOrder);
  const firstImage = activeImages[0];
  const mobileImage = activeImages[1];
  const imageStorageId = firstImage?.storageId ?? row.storageId;
  const directImageUrl =
    cleanDirectImageUrl(firstImage?.imageUrl) ||
    cleanDirectImageUrl(firstImage?.resolvedUrl) ||
    cleanDirectImageUrl(row.imageUrl) ||
    cleanDirectImageUrl(row.resolvedUrl);
  const directMobileImageUrl =
    cleanDirectImageUrl(mobileImage?.imageUrl) ||
    cleanDirectImageUrl(mobileImage?.resolvedUrl);
  const [imageUrl, mobileImageUrl] = await Promise.all([
    directImageUrl || resolveAssetUrl(ctx, imageStorageId),
    directMobileImageUrl || resolveAssetUrl(ctx, mobileImage?.storageId),
  ]);
  return {
    _id: row._id,
    id: row._id,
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
    mobileImageUrl,
    imageStorageId,
  };
}

type LegacyUpcomingEvent = NonNullable<Doc<"communitySettings">["upcomingEvents"]>[number];

export async function resolveLegacyUpcomingEventSlide(
  ctx: Parameters<typeof resolveAssetUrl>[0],
  slide: LegacyUpcomingEvent,
): Promise<UpcomingEventSlideLike> {
  const [imageUrl, mobileImageUrl] = await Promise.all([
    resolveAssetUrl(ctx, slide.imageWebStorageId ?? slide.imageStorageId),
    resolveAssetUrl(ctx, slide.mobileImageWebStorageId ?? slide.mobileImageStorageId),
  ]);
  return {
    id: `legacy-community:${slide.id}`,
    slotKey: `legacy-community:${slide.id}`,
    slideKey: `legacy-community:${slide.id}`,
    label: slide.title,
    description: slide.subtitle ?? "",
    altText: slide.title,
    caption: slide.subtitle ?? null,
    isActive: slide.isActive,
    sortOrder: slide.sortOrder,
    createdAt: slide.createdAt,
    updatedAt: slide.updatedAt,
    hasImage: Boolean(imageUrl),
    imageUrl,
    mobileImageUrl,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getUpcomingEventRowOrThrow(ctx: { db: any }, id: Id<"landingImageAssets">) {
  const row = (await ctx.db.get(id)) as LandingAssetRow | null;
  if (!row || !isUpcomingEventSlide(row)) {
    throw new ConvexError("Slide Upcoming Event tidak ditemukan.");
  }
  return row;
}
