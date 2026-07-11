// Community Settings (singleton).
//
// Holds signed-in Home tab content that admins can edit without
// redeploying: hero banner, intro copy, social links, admin contact,
// legacy single champion fallback, Upcoming Event homepage slides,
// and Champion Showcase homepage slides.

import { ConvexError, v } from "convex/values";
import type { Id, Doc } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requireAdmin } from "./admin_auth";
import {
  HOMEPAGE_SLIDE_LIMITS,
  buildChampionShowcaseSlide,
  buildChampionShowcaseTitle,
  buildUpcomingEventSlide,
  nextSlideSortOrder,
  normalizeHomepageCtaHref,
  normalizeOptionalText,
  normalizeOptionalTimestamp,
  normalizeSortOrder,
  reorderSlidesByIds,
  selectPublicChampionShowcases,
  selectPublicUpcomingEvents,
  sortSlidesByOrder,
  toggleSlideActive,
  type ChampionShowcaseSlideResolved,
  type UpcomingEventSlideResolved,
} from "../src/lib/homepage-slides";

declare const crypto: {
  randomUUID(): string;
};

const SOSMED_PLATFORMS = ["discord", "instagram", "threads", "youtube", "tiktok"] as const;

type CommunitySettingsDoc = Doc<"communitySettings">;
type CommunitySettingsId = Id<"communitySettings">;
type StorageId = Id<"_storage">;
type UpcomingEventRow = NonNullable<CommunitySettingsDoc["upcomingEvents"]>[number];
type ChampionShowcaseRow = NonNullable<CommunitySettingsDoc["championShowcases"]>[number];

type CommunitySettingsBase = {
  _id: CommunitySettingsId | null;
  heroImageUrl: string | null;
  heroImageOriginalUrl?: string | null;
  heroImageWebUrl?: string | null;
  heroImageThumbnailUrl?: string | null;
  introText: string | null;
  sosmedLinks: Array<{ platform: string; username: string; url: string }>;
  adminWhatsappNumber: string | null;
  championPhotoUrl: string | null;
  championPhotoOriginalUrl?: string | null;
  championPhotoWebUrl?: string | null;
  championPhotoThumbnailUrl?: string | null;
  championTeamName: string | null;
  championCaption: string | null;
  updatedAt: number | null;
};

type AdminUpcomingEventSlide = UpcomingEventSlideResolved & {
  warning: string | null;
};

type AdminChampionShowcaseSlide = ChampionShowcaseSlideResolved & {
  warning: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function getStorageId(value: unknown): StorageId | undefined {
  return typeof value === "string" && value.trim().length > 0 ? (value as StorageId) : undefined;
}

function cleanUrlField(value: string | null | undefined, label: string) {
  const href = normalizeHomepageCtaHref(value);
  if ((value ?? "").trim() && !href) {
    throw new ConvexError(`${label} harus berupa path internal /... atau URL http(s)://...`);
  }
  return href ?? undefined;
}

function validateSocialLinks(
  sosmedLinks:
    | Array<{ platform: string; username: string; url: string }>
    | undefined,
) {
  if (!sosmedLinks) return;
  for (const item of sosmedLinks) {
    if (!SOSMED_PLATFORMS.includes(item.platform as never)) {
      throw new ConvexError(`Platform sosmed tidak valid: ${item.platform}`);
    }
    if (!item.url.match(/^https?:\/\//)) {
      throw new ConvexError(`URL ${item.platform} harus lengkap (mulai http://).`);
    }
  }
}

function validateAdminWhatsappNumber(value: string | undefined) {
  if (
    value !== undefined &&
    value !== "" &&
    !/^\+?\d{8,15}$/.test(value.replace(/\s|-/g, ""))
  ) {
    throw new ConvexError("Nomor WhatsApp admin gak valid. Format: +628xxxxxxxxxx");
  }
}

function requireText(value: string | null, label: string) {
  if (!value) throw new ConvexError(`${label} wajib diisi.`);
  return value;
}

function validateDateRange(startsAt: number | null, endsAt: number | null) {
  if (startsAt !== null && endsAt !== null && endsAt < startsAt) {
    throw new ConvexError("Tanggal selesai harus setelah tanggal mulai.");
  }
}

async function getCommunitySettingsRow(
  ctx: QueryCtx | MutationCtx,
): Promise<CommunitySettingsDoc | null> {
  return await ctx.db.query("communitySettings").first();
}

async function ensureCommunitySettingsRow(ctx: MutationCtx): Promise<CommunitySettingsDoc> {
  const existing = await getCommunitySettingsRow(ctx);
  if (existing) return existing;
  const id = await ctx.db.insert("communitySettings", { updatedAt: Date.now() });
  const created = await ctx.db.get(id);
  if (!created) throw new ConvexError("Gagal menyiapkan community settings.");
  return created;
}

async function resolveStorageUrl(
  ctx: QueryCtx | MutationCtx,
  storageId: StorageId | undefined,
): Promise<string | null> {
  if (!storageId) return null;
  try {
    return await ctx.storage.getUrl(storageId);
  } catch {
    return null;
  }
}

async function deleteStorageIds(
  ctx: MutationCtx,
  storageIds: Array<StorageId | undefined | null>,
): Promise<void> {
  const seen = new Set<string>();
  for (const storageId of storageIds) {
    if (!storageId || seen.has(storageId)) continue;
    seen.add(storageId);
    try {
      await ctx.storage.delete(storageId);
    } catch {
      // best-effort
    }
  }
}

function buildBaseSettingsResponse(
  row: CommunitySettingsDoc | null,
  heroImageUrl: string | null,
  championPhotoUrl: string | null,
  heroImageOriginalUrl: string | null = null,
  heroImageWebUrl: string | null = null,
  heroImageThumbnailUrl: string | null = null,
  championPhotoOriginalUrl: string | null = null,
  championPhotoWebUrl: string | null = null,
  championPhotoThumbnailUrl: string | null = null,
): CommunitySettingsBase {
  return {
    _id: row?._id ?? null,
    heroImageUrl,
    heroImageOriginalUrl: heroImageOriginalUrl || heroImageUrl,
    heroImageWebUrl: heroImageWebUrl || heroImageUrl,
    heroImageThumbnailUrl: heroImageThumbnailUrl || heroImageUrl,
    introText: row?.introText ?? null,
    sosmedLinks: normalizeSocialLinksForRead(row?.sosmedLinks),
    adminWhatsappNumber: row?.adminWhatsappNumber ?? null,
    championPhotoUrl,
    championPhotoOriginalUrl: championPhotoOriginalUrl || championPhotoUrl,
    championPhotoWebUrl: championPhotoWebUrl || championPhotoUrl,
    championPhotoThumbnailUrl: championPhotoThumbnailUrl || championPhotoUrl,
    championTeamName: row?.championTeamName ?? null,
    championCaption: row?.championCaption ?? null,
    updatedAt: row?.updatedAt ?? null,
  };
}

export function normalizeSocialLinksForRead(
  input: unknown,
): Array<{ platform: string; username: string; url: string }> {
  if (!Array.isArray(input)) return [];
  return input.flatMap((item) => {
    if (!isRecord(item)) return [];
    const platform = normalizeOptionalText(getString(item.platform), 32);
    const username = normalizeOptionalText(getString(item.username), 80);
    const url = normalizeOptionalText(getString(item.url), 500);
    if (!platform || !username || !url) return [];
    return [{ platform, username, url }];
  });
}

export function normalizeUpcomingEventsForRead(input: unknown): UpcomingEventRow[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((item, index) => {
    if (!isRecord(item)) return [];

    const startsAt = normalizeOptionalTimestamp(item.startsAt);
    const endsAt = normalizeOptionalTimestamp(item.endsAt);
    const ctaHref = normalizeHomepageCtaHref(getString(item.ctaHref)) ?? undefined;
    const title = normalizeOptionalText(getString(item.title), HOMEPAGE_SLIDE_LIMITS.title) ?? "";

    return [
      {
        id:
          normalizeOptionalText(getString(item.id), 128) ??
          `legacy-upcoming-${index + 1}`,
        title,
        subtitle:
          normalizeOptionalText(getString(item.subtitle), HOMEPAGE_SLIDE_LIMITS.subtitle) ??
          undefined,
        imageStorageId: getStorageId(item.imageStorageId),
        mobileImageStorageId: getStorageId(item.mobileImageStorageId),
        badge: normalizeOptionalText(getString(item.badge), HOMEPAGE_SLIDE_LIMITS.badge) ?? undefined,
        ctaLabel: ctaHref
          ? normalizeOptionalText(getString(item.ctaLabel), HOMEPAGE_SLIDE_LIMITS.ctaLabel) ??
            undefined
          : undefined,
        ctaHref,
        isActive: item.isActive === true,
        sortOrder: normalizeSortOrder(item.sortOrder, index + 1),
        startsAt: startsAt ?? undefined,
        endsAt: endsAt ?? undefined,
        createdAt: typeof item.createdAt === "number" ? item.createdAt : 0,
        updatedAt: typeof item.updatedAt === "number" ? item.updatedAt : 0,
      },
    ];
  });
}

export function normalizeChampionShowcasesForRead(input: unknown): ChampionShowcaseRow[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((item, index) => {
    if (!isRecord(item)) return [];

    const championTeamName =
      normalizeOptionalText(
        getString(item.championTeamName),
        HOMEPAGE_SLIDE_LIMITS.championTeamName,
      ) ?? "";
    const rawTitle = normalizeOptionalText(getString(item.title), HOMEPAGE_SLIDE_LIMITS.title);
    const ctaHref = normalizeHomepageCtaHref(getString(item.ctaHref)) ?? undefined;

    return [
      {
        id:
          normalizeOptionalText(getString(item.id), 128) ??
          `legacy-champion-${index + 1}`,
        seasonLabel:
          normalizeOptionalText(getString(item.seasonLabel), HOMEPAGE_SLIDE_LIMITS.seasonLabel) ??
          "",
        title:
          rawTitle ??
          (championTeamName ? buildChampionShowcaseTitle(championTeamName, null) : ""),
        subtitle:
          normalizeOptionalText(getString(item.subtitle), HOMEPAGE_SLIDE_LIMITS.subtitle) ??
          undefined,
        championTeamName,
        imageStorageId: getStorageId(item.imageStorageId),
        mobileImageStorageId: getStorageId(item.mobileImageStorageId),
        ctaLabel: ctaHref
          ? normalizeOptionalText(getString(item.ctaLabel), HOMEPAGE_SLIDE_LIMITS.ctaLabel) ??
            undefined
          : undefined,
        ctaHref,
        isActive: item.isActive === true,
        sortOrder: normalizeSortOrder(item.sortOrder, index + 1),
        createdAt: typeof item.createdAt === "number" ? item.createdAt : 0,
        updatedAt: typeof item.updatedAt === "number" ? item.updatedAt : 0,
      },
    ];
  });
}

export function normalizeUpcomingEventRecord(input: {
  id: string;
  title?: string | null;
  subtitle?: string | null;
  imageStorageId?: StorageId | null;
  mobileImageStorageId?: StorageId | null;
  badge?: string | null;
  ctaLabel?: string | null;
  ctaHref?: string | null;
  isActive?: boolean | null;
  sortOrder?: number | string | null;
  startsAt?: number | string | null;
  endsAt?: number | string | null;
  createdAt?: number | null;
  updatedAt?: number | null;
}): UpcomingEventRow {
  const title = requireText(
    normalizeOptionalText(input.title, HOMEPAGE_SLIDE_LIMITS.title),
    "Title upcoming event",
  );
  const startsAt = normalizeOptionalTimestamp(input.startsAt);
  const endsAt = normalizeOptionalTimestamp(input.endsAt);
  validateDateRange(startsAt, endsAt);

  const ctaHref = cleanUrlField(input.ctaHref, "CTA href");
  const ctaLabel = ctaHref
    ? normalizeOptionalText(input.ctaLabel, HOMEPAGE_SLIDE_LIMITS.ctaLabel) ?? undefined
    : undefined;

  if (input.isActive === true && !input.imageStorageId) {
    throw new ConvexError("Image utama wajib diisi sebelum slide diaktifkan.");
  }

  return {
    id: input.id,
    title,
    subtitle: normalizeOptionalText(input.subtitle, HOMEPAGE_SLIDE_LIMITS.subtitle) ?? undefined,
    imageStorageId: input.imageStorageId ?? undefined,
    mobileImageStorageId: input.mobileImageStorageId ?? undefined,
    badge: normalizeOptionalText(input.badge, HOMEPAGE_SLIDE_LIMITS.badge) ?? undefined,
    ctaLabel,
    ctaHref,
    isActive: input.isActive === true,
    sortOrder: normalizeSortOrder(input.sortOrder, 0),
    startsAt: startsAt ?? undefined,
    endsAt: endsAt ?? undefined,
    createdAt: typeof input.createdAt === "number" ? input.createdAt : Date.now(),
    updatedAt: typeof input.updatedAt === "number" ? input.updatedAt : Date.now(),
  };
}

export function normalizeChampionShowcaseRecord(input: {
  id: string;
  seasonLabel?: string | null;
  title?: string | null;
  subtitle?: string | null;
  championTeamName?: string | null;
  imageStorageId?: StorageId | null;
  mobileImageStorageId?: StorageId | null;
  ctaLabel?: string | null;
  ctaHref?: string | null;
  isActive?: boolean | null;
  sortOrder?: number | string | null;
  createdAt?: number | null;
  updatedAt?: number | null;
}): ChampionShowcaseRow {
  const seasonLabel = requireText(
    normalizeOptionalText(input.seasonLabel, HOMEPAGE_SLIDE_LIMITS.seasonLabel),
    "Season label",
  );
  const championTeamName = requireText(
    normalizeOptionalText(
      input.championTeamName,
      HOMEPAGE_SLIDE_LIMITS.championTeamName,
    ),
    "Nama tim juara",
  );

  const ctaHref = cleanUrlField(input.ctaHref, "CTA href");
  const ctaLabel = ctaHref
    ? normalizeOptionalText(input.ctaLabel, HOMEPAGE_SLIDE_LIMITS.ctaLabel) ?? undefined
    : undefined;

  if (input.isActive === true && !input.imageStorageId) {
    throw new ConvexError("Image utama wajib diisi sebelum showcase diaktifkan.");
  }

  return {
    id: input.id,
    seasonLabel,
    title: buildChampionShowcaseTitle(championTeamName, input.title),
    subtitle: normalizeOptionalText(input.subtitle, HOMEPAGE_SLIDE_LIMITS.subtitle) ?? undefined,
    championTeamName,
    imageStorageId: input.imageStorageId ?? undefined,
    mobileImageStorageId: input.mobileImageStorageId ?? undefined,
    ctaLabel,
    ctaHref,
    isActive: input.isActive === true,
    sortOrder: normalizeSortOrder(input.sortOrder, 0),
    createdAt: typeof input.createdAt === "number" ? input.createdAt : Date.now(),
    updatedAt: typeof input.updatedAt === "number" ? input.updatedAt : Date.now(),
  };
}

async function resolveUpcomingEventSlides(
  ctx: QueryCtx | MutationCtx,
  slides: unknown,
  now = Date.now(),
): Promise<any[]> {
  const resolved = await Promise.all(
    normalizeUpcomingEventsForRead(slides).map(async (slide) => {
      const [
        imageUrl,
        webUrl,
        originalUrl,
        thumbnailUrl,
        mobileImageUrl,
        mobileWebUrl,
        mobileOriginalUrl,
        mobileThumbnailUrl,
      ] = await Promise.all([
        resolveStorageUrl(ctx, slide.imageStorageId),
        resolveStorageUrl(ctx, slide.imageWebStorageId),
        resolveStorageUrl(ctx, slide.imageOriginalStorageId),
        resolveStorageUrl(ctx, slide.imageThumbnailStorageId),
        resolveStorageUrl(ctx, slide.mobileImageStorageId),
        resolveStorageUrl(ctx, slide.mobileImageWebStorageId),
        resolveStorageUrl(ctx, slide.mobileImageOriginalStorageId),
        resolveStorageUrl(ctx, slide.mobileImageThumbnailStorageId),
      ]);
      const built = buildUpcomingEventSlide(
        {
          ...slide,
          imageUrl,
          webUrl,
          originalUrl,
          thumbnailUrl,
          mobileImageUrl,
          mobileWebUrl,
          mobileOriginalUrl,
          mobileThumbnailUrl,
        },
        now,
      );
      const warning = !built.hasImage
        ? built.isActive
          ? "Slide aktif butuh gambar sebelum tampil di homepage."
          : "Belum ada image utama."
        : built.isActive && built.endsAt !== null && built.endsAt < now
          ? "Event sudah lewat, slide tidak tampil di homepage."
          : built.isActive && !built.willAppearOnHomepage
            ? "Slide aktif tapi belum memenuhi syarat tampil di homepage."
            : !built.isActive
              ? "Slide nonaktif."
              : null;
      return { ...built, warning };
    }),
  );
  return sortSlidesByOrder(resolved);
}

async function resolveChampionShowcaseSlides(
  ctx: QueryCtx | MutationCtx,
  slides: unknown,
): Promise<any[]> {
  const resolved = await Promise.all(
    normalizeChampionShowcasesForRead(slides).map(async (slide) => {
      const [
        imageUrl,
        webUrl,
        originalUrl,
        thumbnailUrl,
        mobileImageUrl,
        mobileWebUrl,
        mobileOriginalUrl,
        mobileThumbnailUrl,
      ] = await Promise.all([
        resolveStorageUrl(ctx, slide.imageStorageId),
        resolveStorageUrl(ctx, slide.imageWebStorageId),
        resolveStorageUrl(ctx, slide.imageOriginalStorageId),
        resolveStorageUrl(ctx, slide.imageThumbnailStorageId),
        resolveStorageUrl(ctx, slide.mobileImageStorageId),
        resolveStorageUrl(ctx, slide.mobileImageWebStorageId),
        resolveStorageUrl(ctx, slide.mobileImageOriginalStorageId),
        resolveStorageUrl(ctx, slide.mobileImageThumbnailStorageId),
      ]);
      const built = buildChampionShowcaseSlide({
        ...slide,
        imageUrl,
        webUrl,
        originalUrl,
        thumbnailUrl,
        mobileImageUrl,
        mobileWebUrl,
        mobileOriginalUrl,
        mobileThumbnailUrl,
      });
      const warning = !built.hasImage
        ? built.isActive
          ? "Showcase aktif butuh gambar sebelum tampil di homepage."
          : "Belum ada image utama."
        : built.isActive && !built.willAppearOnHomepage
          ? "Showcase aktif tapi belum memenuhi syarat tampil di homepage."
          : !built.isActive
            ? "Showcase nonaktif."
            : null;
      return { ...built, warning };
    }),
  );
  return sortSlidesByOrder(resolved);
}

function findUpcomingEventSlide(slides: UpcomingEventRow[], id: string): UpcomingEventRow {
  const slide = slides.find((item) => item.id === id);
  if (!slide) throw new ConvexError("Upcoming event slide tidak ditemukan.");
  return slide;
}

function findChampionShowcaseSlide(
  slides: ChampionShowcaseRow[],
  id: string,
): ChampionShowcaseRow {
  const slide = slides.find((item) => item.id === id);
  if (!slide) throw new ConvexError("Champion showcase slide tidak ditemukan.");
  return slide;
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const getCommunitySettings = query({
  args: {},
  handler: async (ctx) => {
    const row = await getCommunitySettingsRow(ctx);
    const [
      heroImageUrl,
      heroImageOriginalUrl,
      heroImageWebUrl,
      heroImageThumbnailUrl,
      championPhotoUrl,
      championPhotoOriginalUrl,
      championPhotoWebUrl,
      championPhotoThumbnailUrl,
      upcomingEvents,
      championShowcases,
    ] = await Promise.all([
      resolveStorageUrl(ctx, row?.heroImageStorageId),
      resolveStorageUrl(ctx, row?.heroImageOriginalStorageId),
      resolveStorageUrl(ctx, row?.heroImageWebStorageId),
      resolveStorageUrl(ctx, row?.heroImageThumbnailStorageId),
      resolveStorageUrl(ctx, row?.championPhotoStorageId),
      resolveStorageUrl(ctx, row?.championPhotoOriginalStorageId),
      resolveStorageUrl(ctx, row?.championPhotoWebStorageId),
      resolveStorageUrl(ctx, row?.championPhotoThumbnailStorageId),
      resolveUpcomingEventSlides(ctx, row?.upcomingEvents),
      resolveChampionShowcaseSlides(ctx, row?.championShowcases),
    ]);

    return {
      ...buildBaseSettingsResponse(
        row,
        heroImageUrl,
        championPhotoUrl,
        heroImageOriginalUrl,
        heroImageWebUrl,
        heroImageThumbnailUrl,
        championPhotoOriginalUrl,
        championPhotoWebUrl,
        championPhotoThumbnailUrl,
      ),
      upcomingEvents: selectPublicUpcomingEvents(upcomingEvents),
      championShowcases: selectPublicChampionShowcases(championShowcases),
    };
  },
});

export const getAdminCommunitySettings = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);

    const row = await getCommunitySettingsRow(ctx);
    const [
      heroImageUrl,
      heroImageOriginalUrl,
      heroImageWebUrl,
      heroImageThumbnailUrl,
      championPhotoUrl,
      championPhotoOriginalUrl,
      championPhotoWebUrl,
      championPhotoThumbnailUrl,
      upcomingEvents,
      championShowcases,
    ] = await Promise.all([
      resolveStorageUrl(ctx, row?.heroImageStorageId),
      resolveStorageUrl(ctx, row?.heroImageOriginalStorageId),
      resolveStorageUrl(ctx, row?.heroImageWebStorageId),
      resolveStorageUrl(ctx, row?.heroImageThumbnailStorageId),
      resolveStorageUrl(ctx, row?.championPhotoStorageId),
      resolveStorageUrl(ctx, row?.championPhotoOriginalStorageId),
      resolveStorageUrl(ctx, row?.championPhotoWebStorageId),
      resolveStorageUrl(ctx, row?.championPhotoThumbnailStorageId),
      resolveUpcomingEventSlides(ctx, row?.upcomingEvents),
      resolveChampionShowcaseSlides(ctx, row?.championShowcases),
    ]);

    return {
      ...buildBaseSettingsResponse(
        row,
        heroImageUrl,
        championPhotoUrl,
        heroImageOriginalUrl,
        heroImageWebUrl,
        heroImageThumbnailUrl,
        championPhotoOriginalUrl,
        championPhotoWebUrl,
        championPhotoThumbnailUrl,
      ),
      upcomingEvents,
      championShowcases,
    };
  },
});

// ---------------------------------------------------------------------------
// Mutations (all admin-gated)
// ---------------------------------------------------------------------------

export const upsertCommunitySettings = mutation({
  args: {
    adminToken: v.string(),
    introText: v.optional(v.string()),
    sosmedLinks: v.optional(
      v.array(
        v.object({
          platform: v.string(),
          username: v.string(),
          url: v.string(),
        }),
      ),
    ),
    adminWhatsappNumber: v.optional(v.string()),
    championTeamName: v.optional(v.string()),
    championCaption: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);

    validateSocialLinks(args.sosmedLinks);
    validateAdminWhatsappNumber(args.adminWhatsappNumber);

    const existing = await ensureCommunitySettingsRow(ctx);
    const now = Date.now();

    await ctx.db.patch(existing._id, {
      introText: args.introText?.trim() || undefined,
      sosmedLinks: args.sosmedLinks,
      adminWhatsappNumber: args.adminWhatsappNumber?.trim() || undefined,
      championTeamName: args.championTeamName?.trim() || undefined,
      championCaption: args.championCaption?.trim() || undefined,
      updatedAt: now,
    });

    return { id: existing._id };
  },
});

/** Step 1 of image upload — returns one-shot signed URL. */
export const generateCommunityImageUploadUrl = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    return await ctx.storage.generateUploadUrl();
  },
});

export const setHeroImage = mutation({
  args: {
    adminToken: v.string(),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, { adminToken, storageId }) => {
    await requireAdmin(ctx, adminToken);
    const existing = await ensureCommunitySettingsRow(ctx);
    const previous = existing.heroImageStorageId;
    const now = Date.now();

    await ctx.db.patch(existing._id, {
      heroImageStorageId: storageId,
      updatedAt: now,
    });
    await deleteStorageIds(ctx, [previous && previous !== storageId ? previous : undefined]);
    return { id: existing._id };
  },
});

export const clearHeroImage = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const existing = await getCommunitySettingsRow(ctx);
    if (!existing || !existing.heroImageStorageId) return null;
    const previous = existing.heroImageStorageId;
    await ctx.db.patch(existing._id, {
      heroImageStorageId: undefined,
      updatedAt: Date.now(),
    });
    await deleteStorageIds(ctx, [previous]);
    return null;
  },
});

export const setChampionPhoto = mutation({
  args: {
    adminToken: v.string(),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, { adminToken, storageId }) => {
    await requireAdmin(ctx, adminToken);
    const existing = await ensureCommunitySettingsRow(ctx);
    const previous = existing.championPhotoStorageId;
    const now = Date.now();

    await ctx.db.patch(existing._id, {
      championPhotoStorageId: storageId,
      updatedAt: now,
    });
    await deleteStorageIds(ctx, [previous && previous !== storageId ? previous : undefined]);
    return { id: existing._id };
  },
});

export const clearChampionPhoto = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const existing = await getCommunitySettingsRow(ctx);
    if (!existing || !existing.championPhotoStorageId) return null;
    const previous = existing.championPhotoStorageId;
    await ctx.db.patch(existing._id, {
      championPhotoStorageId: undefined,
      updatedAt: Date.now(),
    });
    await deleteStorageIds(ctx, [previous]);
    return null;
  },
});

export const createUpcomingEventSlide = mutation({
  args: {
    adminToken: v.string(),
    title: v.optional(v.string()),
    subtitle: v.optional(v.string()),
    imageStorageId: v.optional(v.id("_storage")),
    mobileImageStorageId: v.optional(v.id("_storage")),
    badge: v.optional(v.string()),
    ctaLabel: v.optional(v.string()),
    ctaHref: v.optional(v.string()),
    isActive: v.optional(v.boolean()),
    sortOrder: v.optional(v.number()),
    startsAt: v.optional(v.number()),
    endsAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const row = await ensureCommunitySettingsRow(ctx);
    const slides = row.upcomingEvents ?? [];
    const now = Date.now();
    const slide = normalizeUpcomingEventRecord({
      id: crypto.randomUUID(),
      title: args.title ?? "Upcoming Event Baru",
      subtitle: args.subtitle,
      imageStorageId: args.imageStorageId,
      mobileImageStorageId: args.mobileImageStorageId,
      badge: args.badge,
      ctaLabel: args.ctaLabel,
      ctaHref: args.ctaHref,
      isActive: args.isActive ?? false,
      sortOrder: args.sortOrder ?? nextSlideSortOrder(slides),
      startsAt: args.startsAt,
      endsAt: args.endsAt,
      createdAt: now,
      updatedAt: now,
    });
    const nextSlides = sortSlidesByOrder([...slides, slide]);
    await ctx.db.patch(row._id, {
      upcomingEvents: nextSlides,
      updatedAt: now,
    });
    return { ok: true, id: slide.id };
  },
});

export const updateUpcomingEventSlide = mutation({
  args: {
    adminToken: v.string(),
    id: v.string(),
    title: v.optional(v.string()),
    subtitle: v.optional(v.union(v.string(), v.null())),
    imageStorageId: v.optional(v.union(v.id("_storage"), v.null())),
    mobileImageStorageId: v.optional(v.union(v.id("_storage"), v.null())),
    badge: v.optional(v.union(v.string(), v.null())),
    ctaLabel: v.optional(v.union(v.string(), v.null())),
    ctaHref: v.optional(v.union(v.string(), v.null())),
    isActive: v.optional(v.boolean()),
    sortOrder: v.optional(v.number()),
    startsAt: v.optional(v.union(v.number(), v.null())),
    endsAt: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const row = await ensureCommunitySettingsRow(ctx);
    const slides = row.upcomingEvents ?? [];
    const existing = findUpcomingEventSlide(slides, args.id);
    const now = Date.now();

    const nextImageStorageId =
      args.imageStorageId === undefined ? existing.imageStorageId : args.imageStorageId ?? undefined;
    const nextMobileImageStorageId =
      args.mobileImageStorageId === undefined
        ? existing.mobileImageStorageId
        : args.mobileImageStorageId ?? undefined;

    const nextSlide = normalizeUpcomingEventRecord({
      ...existing,
      title: args.title !== undefined ? args.title : existing.title,
      subtitle: args.subtitle !== undefined ? args.subtitle : existing.subtitle,
      imageStorageId: nextImageStorageId,
      mobileImageStorageId: nextMobileImageStorageId,
      badge: args.badge !== undefined ? args.badge : existing.badge,
      ctaLabel: args.ctaLabel !== undefined ? args.ctaLabel : existing.ctaLabel,
      ctaHref: args.ctaHref !== undefined ? args.ctaHref : existing.ctaHref,
      isActive: args.isActive ?? existing.isActive,
      sortOrder: args.sortOrder ?? existing.sortOrder,
      startsAt: args.startsAt !== undefined ? args.startsAt : existing.startsAt,
      endsAt: args.endsAt !== undefined ? args.endsAt : existing.endsAt,
      createdAt: existing.createdAt,
      updatedAt: now,
    });

    const nextSlides = sortSlidesByOrder(
      slides.map((slide) => (slide.id === args.id ? nextSlide : slide)),
    );
    await ctx.db.patch(row._id, {
      upcomingEvents: nextSlides,
      updatedAt: now,
    });
    await deleteStorageIds(ctx, [
      existing.imageStorageId !== nextImageStorageId ? existing.imageStorageId : undefined,
      existing.mobileImageStorageId !== nextMobileImageStorageId
        ? existing.mobileImageStorageId
        : undefined,
    ]);
    return { ok: true };
  },
});

export const deleteUpcomingEventSlide = mutation({
  args: {
    adminToken: v.string(),
    id: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const row = await ensureCommunitySettingsRow(ctx);
    const slides = row.upcomingEvents ?? [];
    const existing = findUpcomingEventSlide(slides, args.id);
    const nextSlides = slides.filter((slide) => slide.id !== args.id);
    await ctx.db.patch(row._id, {
      upcomingEvents: nextSlides,
      updatedAt: Date.now(),
    });
    await deleteStorageIds(ctx, [existing.imageStorageId, existing.mobileImageStorageId]);
    return { ok: true };
  },
});

export const reorderUpcomingEventSlides = mutation({
  args: {
    adminToken: v.string(),
    ids: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const row = await ensureCommunitySettingsRow(ctx);
    const reordered = reorderSlidesByIds(row.upcomingEvents ?? [], args.ids).map((slide) => ({
      ...slide,
      updatedAt: Date.now(),
    }));
    await ctx.db.patch(row._id, {
      upcomingEvents: reordered,
      updatedAt: Date.now(),
    });
    return { ok: true };
  },
});

export const toggleUpcomingEventSlide = mutation({
  args: {
    adminToken: v.string(),
    id: v.string(),
    isActive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const row = await ensureCommunitySettingsRow(ctx);
    const slides = row.upcomingEvents ?? [];
    const existing = findUpcomingEventSlide(slides, args.id);
    const nextIsActive = typeof args.isActive === "boolean" ? args.isActive : !existing.isActive;
    const nextSlide = normalizeUpcomingEventRecord({
      ...existing,
      isActive: nextIsActive,
      updatedAt: Date.now(),
    });
    const nextSlides = sortSlidesByOrder(
      toggleSlideActive(
        slides.map((slide) => (slide.id === args.id ? nextSlide : slide)),
        args.id,
        nextIsActive,
      ),
    );
    await ctx.db.patch(row._id, {
      upcomingEvents: nextSlides,
      updatedAt: Date.now(),
    });
    return { ok: true, isActive: nextIsActive };
  },
});

export const createChampionShowcaseSlide = mutation({
  args: {
    adminToken: v.string(),
    seasonLabel: v.optional(v.string()),
    title: v.optional(v.string()),
    subtitle: v.optional(v.string()),
    championTeamName: v.optional(v.string()),
    imageStorageId: v.optional(v.id("_storage")),
    mobileImageStorageId: v.optional(v.id("_storage")),
    ctaLabel: v.optional(v.string()),
    ctaHref: v.optional(v.string()),
    isActive: v.optional(v.boolean()),
    sortOrder: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const row = await ensureCommunitySettingsRow(ctx);
    const slides = row.championShowcases ?? [];
    const now = Date.now();
    const slide = normalizeChampionShowcaseRecord({
      id: crypto.randomUUID(),
      seasonLabel: args.seasonLabel ?? "Season Baru",
      title: args.title,
      subtitle: args.subtitle,
      championTeamName: args.championTeamName ?? "Tim Juara",
      imageStorageId: args.imageStorageId,
      mobileImageStorageId: args.mobileImageStorageId,
      ctaLabel: args.ctaLabel,
      ctaHref: args.ctaHref,
      isActive: args.isActive ?? false,
      sortOrder: args.sortOrder ?? nextSlideSortOrder(slides),
      createdAt: now,
      updatedAt: now,
    });
    const nextSlides = sortSlidesByOrder([...slides, slide]);
    await ctx.db.patch(row._id, {
      championShowcases: nextSlides,
      updatedAt: now,
    });
    return { ok: true, id: slide.id };
  },
});

export const updateChampionShowcaseSlide = mutation({
  args: {
    adminToken: v.string(),
    id: v.string(),
    seasonLabel: v.optional(v.string()),
    title: v.optional(v.union(v.string(), v.null())),
    subtitle: v.optional(v.union(v.string(), v.null())),
    championTeamName: v.optional(v.string()),
    imageStorageId: v.optional(v.union(v.id("_storage"), v.null())),
    mobileImageStorageId: v.optional(v.union(v.id("_storage"), v.null())),
    ctaLabel: v.optional(v.union(v.string(), v.null())),
    ctaHref: v.optional(v.union(v.string(), v.null())),
    isActive: v.optional(v.boolean()),
    sortOrder: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const row = await ensureCommunitySettingsRow(ctx);
    const slides = row.championShowcases ?? [];
    const existing = findChampionShowcaseSlide(slides, args.id);
    const now = Date.now();

    const nextImageStorageId =
      args.imageStorageId === undefined ? existing.imageStorageId : args.imageStorageId ?? undefined;
    const nextMobileImageStorageId =
      args.mobileImageStorageId === undefined
        ? existing.mobileImageStorageId
        : args.mobileImageStorageId ?? undefined;

    const nextSlide = normalizeChampionShowcaseRecord({
      ...existing,
      seasonLabel: args.seasonLabel !== undefined ? args.seasonLabel : existing.seasonLabel,
      title: args.title !== undefined ? args.title : existing.title,
      subtitle: args.subtitle !== undefined ? args.subtitle : existing.subtitle,
      championTeamName:
        args.championTeamName !== undefined ? args.championTeamName : existing.championTeamName,
      imageStorageId: nextImageStorageId,
      mobileImageStorageId: nextMobileImageStorageId,
      ctaLabel: args.ctaLabel !== undefined ? args.ctaLabel : existing.ctaLabel,
      ctaHref: args.ctaHref !== undefined ? args.ctaHref : existing.ctaHref,
      isActive: args.isActive ?? existing.isActive,
      sortOrder: args.sortOrder ?? existing.sortOrder,
      createdAt: existing.createdAt,
      updatedAt: now,
    });

    const nextSlides = sortSlidesByOrder(
      slides.map((slide) => (slide.id === args.id ? nextSlide : slide)),
    );
    await ctx.db.patch(row._id, {
      championShowcases: nextSlides,
      updatedAt: now,
    });
    await deleteStorageIds(ctx, [
      existing.imageStorageId !== nextImageStorageId ? existing.imageStorageId : undefined,
      existing.mobileImageStorageId !== nextMobileImageStorageId
        ? existing.mobileImageStorageId
        : undefined,
    ]);
    return { ok: true };
  },
});

export const deleteChampionShowcaseSlide = mutation({
  args: {
    adminToken: v.string(),
    id: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const row = await ensureCommunitySettingsRow(ctx);
    const slides = row.championShowcases ?? [];
    const existing = findChampionShowcaseSlide(slides, args.id);
    const nextSlides = slides.filter((slide) => slide.id !== args.id);
    await ctx.db.patch(row._id, {
      championShowcases: nextSlides,
      updatedAt: Date.now(),
    });
    await deleteStorageIds(ctx, [existing.imageStorageId, existing.mobileImageStorageId]);
    return { ok: true };
  },
});

export const reorderChampionShowcaseSlides = mutation({
  args: {
    adminToken: v.string(),
    ids: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const row = await ensureCommunitySettingsRow(ctx);
    const reordered = reorderSlidesByIds(row.championShowcases ?? [], args.ids).map((slide) => ({
      ...slide,
      updatedAt: Date.now(),
    }));
    await ctx.db.patch(row._id, {
      championShowcases: reordered,
      updatedAt: Date.now(),
    });
    return { ok: true };
  },
});

export const toggleChampionShowcaseSlide = mutation({
  args: {
    adminToken: v.string(),
    id: v.string(),
    isActive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const row = await ensureCommunitySettingsRow(ctx);
    const slides = row.championShowcases ?? [];
    const existing = findChampionShowcaseSlide(slides, args.id);
    const nextIsActive = typeof args.isActive === "boolean" ? args.isActive : !existing.isActive;
    const nextSlide = normalizeChampionShowcaseRecord({
      ...existing,
      isActive: nextIsActive,
      updatedAt: Date.now(),
    });
    const nextSlides = sortSlidesByOrder(
      toggleSlideActive(
        slides.map((slide) => (slide.id === args.id ? nextSlide : slide)),
        args.id,
        nextIsActive,
      ),
    );
    await ctx.db.patch(row._id, {
      championShowcases: nextSlides,
      updatedAt: Date.now(),
    });
    return { ok: true, isActive: nextIsActive };
  },
});

// Re-export sosmed enum for the frontend admin form.
export const COMMUNITY_SOSMED_PLATFORMS = SOSMED_PLATFORMS;
