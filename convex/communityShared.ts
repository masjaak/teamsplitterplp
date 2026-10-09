import { ConvexError } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import {
  HOMEPAGE_SLIDE_LIMITS,
  buildChampionShowcaseSlide,
  buildChampionShowcaseTitle,
  buildUpcomingEventSlide,
  normalizeHomepageCtaHref,
  normalizeOptionalText,
  normalizeOptionalTimestamp,
  normalizeSortOrder,
  sortSlidesByOrder,
  type ChampionShowcaseSlideResolved,
  type UpcomingEventSlideResolved,
} from "../src/lib/homepage-slides";

export const SOSMED_PLATFORMS = ["discord", "instagram", "threads", "youtube", "tiktok"] as const;

type CommunitySettingsDoc = Doc<"communitySettings">;
type CommunitySettingsId = Id<"communitySettings">;
type StorageId = Id<"_storage">;
type UpcomingEventRow = NonNullable<CommunitySettingsDoc["upcomingEvents"]>[number];
type ChampionShowcaseRow = NonNullable<CommunitySettingsDoc["championShowcases"]>[number];

type CommunitySettingsBase = {
  _id: CommunitySettingsId | null;
  heroImageUrl: string | null;
  introText: string | null;
  sosmedLinks: Array<{ platform: string; username: string; url: string }>;
  adminWhatsappNumber: string | null;
  championPhotoUrl: string | null;
  championTeamName: string | null;
  championCaption: string | null;
  updatedAt: number | null;
};

type AdminUpcomingEventSlide = UpcomingEventSlideResolved & {
  warning: string | null;
};

type AdminChampionShowcaseSlide = ChampionShowcaseSlideResolved & {
  warning: string | null;
  hasImageStorageId: boolean;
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

export function validateSocialLinks(
  sosmedLinks: Array<{ platform: string; username: string; url: string }> | undefined,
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

export function validateAdminWhatsappNumber(value: string | undefined) {
  if (value !== undefined && value !== "" && !/^\+?\d{8,15}$/.test(value.replace(/\s|-/g, ""))) {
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

export async function getCommunitySettingsRow(
  ctx: QueryCtx | MutationCtx,
): Promise<CommunitySettingsDoc | null> {
  return await ctx.db.query("communitySettings").first();
}

export async function ensureCommunitySettingsRow(ctx: MutationCtx): Promise<CommunitySettingsDoc> {
  const existing = await getCommunitySettingsRow(ctx);
  if (existing) return existing;
  const id = await ctx.db.insert("communitySettings", { updatedAt: Date.now() });
  const created = await ctx.db.get(id);
  if (!created) throw new ConvexError("Gagal menyiapkan community settings.");
  return created;
}

export async function resolveStorageUrl(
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

export async function deleteStorageIds(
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

export function buildBaseSettingsResponse(
  row: CommunitySettingsDoc | null,
  heroImageUrl: string | null,
  championPhotoUrl: string | null,
): CommunitySettingsBase {
  return {
    _id: row?._id ?? null,
    heroImageUrl,
    introText: row?.introText ?? null,
    sosmedLinks: normalizeSocialLinksForRead(row?.sosmedLinks),
    adminWhatsappNumber: row?.adminWhatsappNumber ?? null,
    championPhotoUrl,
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
        id: normalizeOptionalText(getString(item.id), 128) ?? `legacy-upcoming-${index + 1}`,
        title,
        subtitle:
          normalizeOptionalText(getString(item.subtitle), HOMEPAGE_SLIDE_LIMITS.subtitle) ??
          undefined,
        imageStorageId: getStorageId(item.imageStorageId),
        mobileImageStorageId: getStorageId(item.mobileImageStorageId),
        badge:
          normalizeOptionalText(getString(item.badge), HOMEPAGE_SLIDE_LIMITS.badge) ?? undefined,
        ctaLabel: ctaHref
          ? (normalizeOptionalText(getString(item.ctaLabel), HOMEPAGE_SLIDE_LIMITS.ctaLabel) ??
            undefined)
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
        id: normalizeOptionalText(getString(item.id), 128) ?? `legacy-champion-${index + 1}`,
        seasonLabel:
          normalizeOptionalText(getString(item.seasonLabel), HOMEPAGE_SLIDE_LIMITS.seasonLabel) ??
          "",
        title:
          rawTitle ?? (championTeamName ? buildChampionShowcaseTitle(championTeamName, null) : ""),
        subtitle:
          normalizeOptionalText(getString(item.subtitle), HOMEPAGE_SLIDE_LIMITS.subtitle) ??
          undefined,
        championTeamName,
        imageStorageId: getStorageId(item.imageStorageId),
        mobileImageStorageId: getStorageId(item.mobileImageStorageId),
        ctaLabel: ctaHref
          ? (normalizeOptionalText(getString(item.ctaLabel), HOMEPAGE_SLIDE_LIMITS.ctaLabel) ??
            undefined)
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
    ? (normalizeOptionalText(input.ctaLabel, HOMEPAGE_SLIDE_LIMITS.ctaLabel) ?? undefined)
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
    normalizeOptionalText(input.championTeamName, HOMEPAGE_SLIDE_LIMITS.championTeamName),
    "Nama tim juara",
  );

  const ctaHref = cleanUrlField(input.ctaHref, "CTA href");
  const ctaLabel = ctaHref
    ? (normalizeOptionalText(input.ctaLabel, HOMEPAGE_SLIDE_LIMITS.ctaLabel) ?? undefined)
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

export async function resolveUpcomingEventSlides(
  ctx: QueryCtx | MutationCtx,
  slides: unknown,
  now = Date.now(),
): Promise<AdminUpcomingEventSlide[]> {
  const resolved = await Promise.all(
    normalizeUpcomingEventsForRead(slides).map(async (slide) => {
      const [imageUrl, mobileImageUrl] = await Promise.all([
        resolveStorageUrl(ctx, slide.imageStorageId),
        resolveStorageUrl(ctx, slide.mobileImageStorageId),
      ]);
      const built = buildUpcomingEventSlide({ ...slide, imageUrl, mobileImageUrl }, now);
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

export async function resolveChampionShowcaseSlides(
  ctx: QueryCtx | MutationCtx,
  slides: unknown,
): Promise<AdminChampionShowcaseSlide[]> {
  const resolved = await Promise.all(
    normalizeChampionShowcasesForRead(slides).map(async (slide) => {
      const [imageUrl, mobileImageUrl] = await Promise.all([
        resolveStorageUrl(ctx, slide.imageStorageId),
        resolveStorageUrl(ctx, slide.mobileImageStorageId),
      ]);
      const built = buildChampionShowcaseSlide({ ...slide, imageUrl, mobileImageUrl });
      const warning = !built.hasImage
        ? built.isActive
          ? "Showcase aktif butuh gambar sebelum tampil di homepage."
          : "Belum ada image utama."
        : built.isActive && !built.willAppearOnHomepage
          ? "Showcase aktif tapi belum memenuhi syarat tampil di homepage."
          : !built.isActive
            ? "Showcase nonaktif."
            : null;
      return { ...built, hasImageStorageId: Boolean(slide.imageStorageId), warning };
    }),
  );
  return sortSlidesByOrder(resolved);
}

export function findUpcomingEventSlide(slides: UpcomingEventRow[], id: string): UpcomingEventRow {
  const slide = slides.find((item) => item.id === id);
  if (!slide) throw new ConvexError("Upcoming event slide tidak ditemukan.");
  return slide;
}

export function findChampionShowcaseSlide(
  slides: ChampionShowcaseRow[],
  id: string,
): ChampionShowcaseRow {
  const slide = slides.find((item) => item.id === id);
  if (!slide) throw new ConvexError("Champion showcase slide tidak ditemukan.");
  return slide;
}
