// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;
const INTERNAL_PATH_RE = /^\/(?!\/)/;
const EXTERNAL_URL_RE = /^https?:\/\/\S+$/i;

declare class URL {
  protocol: string;
  constructor(input: string, base?: string);
}

export const HOMEPAGE_SLIDE_LIMITS = {
  title: 80,
  subtitle: 180,
  badge: 32,
  ctaLabel: 32,
  ctaHref: 500,
  seasonLabel: 40,
  championTeamName: 80,
} as const;

type MaybeString = string | null | undefined;

export type UpcomingEventSlideResolved = {
  id: string;
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
  mobileImageUrl: string | null;
  webUrl?: string | null;
  originalUrl?: string | null;
  thumbnailUrl?: string | null;
  mobileWebUrl?: string | null;
  mobileOriginalUrl?: string | null;
  mobileThumbnailUrl?: string | null;
  badge: string | null;
  ctaLabel: string | null;
  ctaHref: string | null;
  isActive: boolean;
  sortOrder: number;
  startsAt: number | null;
  endsAt: number | null;
  createdAt: number;
  updatedAt: number;
  hasImage: boolean;
  willAppearOnHomepage: boolean;
};

export type ChampionShowcaseSlideResolved = {
  id: string;
  seasonLabel: string;
  title: string;
  subtitle: string | null;
  championTeamName: string;
  imageUrl: string | null;
  mobileImageUrl: string | null;
  webUrl?: string | null;
  originalUrl?: string | null;
  thumbnailUrl?: string | null;
  mobileWebUrl?: string | null;
  mobileOriginalUrl?: string | null;
  mobileThumbnailUrl?: string | null;
  ctaLabel: string | null;
  ctaHref: string | null;
  isActive: boolean;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
  hasImage: boolean;
  willAppearOnHomepage: boolean;
};

function normalizeText(value: MaybeString, maxLength: number): string {
  return String(value ?? "")
    .normalize("NFKC")
    .replace(CONTROL_CHARS, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

export function normalizeOptionalText(value: MaybeString, maxLength: number): string | null {
  const text = normalizeText(value, maxLength);
  return text.length > 0 ? text : null;
}

export function normalizeSortOrder(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return Math.trunc(parsed);
  }
  return fallback;
}

export function normalizeOptionalTimestamp(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function isSafeHomepageCtaHref(value: MaybeString): value is string {
  const href = normalizeText(value, HOMEPAGE_SLIDE_LIMITS.ctaHref);
  if (!href) return false;
  if (INTERNAL_PATH_RE.test(href)) return true;
  if (!EXTERNAL_URL_RE.test(href)) return false;
  try {
    const url = new URL(href);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function normalizeHomepageCtaHref(value: MaybeString): string | null {
  const href = normalizeText(value, HOMEPAGE_SLIDE_LIMITS.ctaHref);
  return isSafeHomepageCtaHref(href) ? href : null;
}

export function isExternalHomepageHref(href: MaybeString): boolean {
  return typeof href === "string" && /^https?:\/\//i.test(href.trim());
}

export function hasRenderableImageUrl(value: MaybeString): boolean {
  const url = normalizeText(value, HOMEPAGE_SLIDE_LIMITS.ctaHref);
  if (!url) return false;
  return INTERNAL_PATH_RE.test(url) || EXTERNAL_URL_RE.test(url);
}

export function buildChampionShowcaseTitle(
  championTeamName: MaybeString,
  title: MaybeString,
): string {
  return (
    normalizeOptionalText(title, HOMEPAGE_SLIDE_LIMITS.title) ??
    `Juara ${normalizeText(championTeamName, HOMEPAGE_SLIDE_LIMITS.championTeamName)}`
      .replace(/\s+/g, " ")
      .trim()
  );
}

export function buildUpcomingEventSlide(
  input: {
    id: string;
    title?: MaybeString;
    subtitle?: MaybeString;
    imageUrl?: MaybeString;
    webUrl?: MaybeString;
    originalUrl?: MaybeString;
    thumbnailUrl?: MaybeString;
    mobileImageUrl?: MaybeString;
    mobileWebUrl?: MaybeString;
    mobileOriginalUrl?: MaybeString;
    mobileThumbnailUrl?: MaybeString;
    badge?: MaybeString;
    ctaLabel?: MaybeString;
    ctaHref?: MaybeString;
    isActive?: boolean | null;
    sortOrder?: number | string | null;
    startsAt?: number | string | null;
    endsAt?: number | string | null;
    createdAt?: number | null;
    updatedAt?: number | null;
  },
  now = Date.now(),
): UpcomingEventSlideResolved {
  const title = normalizeOptionalText(input.title, HOMEPAGE_SLIDE_LIMITS.title) ?? "";
  const imageUrl = normalizeOptionalText(input.imageUrl, HOMEPAGE_SLIDE_LIMITS.ctaHref);
  const mobileImageUrl = normalizeOptionalText(input.mobileImageUrl, HOMEPAGE_SLIDE_LIMITS.ctaHref);
  const ctaHref = normalizeHomepageCtaHref(input.ctaHref);
  const hasImage = hasRenderableImageUrl(imageUrl);
  const startsAt = normalizeOptionalTimestamp(input.startsAt);
  const endsAt = normalizeOptionalTimestamp(input.endsAt);
  const hasValidDateRange = !(startsAt !== null && endsAt !== null && endsAt < startsAt);
  const isExpired = endsAt !== null && endsAt < now;

  return {
    id: input.id,
    title,
    subtitle: normalizeOptionalText(input.subtitle, HOMEPAGE_SLIDE_LIMITS.subtitle),
    imageUrl,
    mobileImageUrl,
    webUrl: normalizeOptionalText(input.webUrl, HOMEPAGE_SLIDE_LIMITS.ctaHref) || imageUrl,
    originalUrl:
      normalizeOptionalText(input.originalUrl, HOMEPAGE_SLIDE_LIMITS.ctaHref) || imageUrl,
    thumbnailUrl:
      normalizeOptionalText(input.thumbnailUrl, HOMEPAGE_SLIDE_LIMITS.ctaHref) || imageUrl,
    mobileWebUrl:
      normalizeOptionalText(input.mobileWebUrl, HOMEPAGE_SLIDE_LIMITS.ctaHref) || mobileImageUrl,
    mobileOriginalUrl:
      normalizeOptionalText(input.mobileOriginalUrl, HOMEPAGE_SLIDE_LIMITS.ctaHref) ||
      mobileImageUrl,
    mobileThumbnailUrl:
      normalizeOptionalText(input.mobileThumbnailUrl, HOMEPAGE_SLIDE_LIMITS.ctaHref) ||
      mobileImageUrl,
    badge: normalizeOptionalText(input.badge, HOMEPAGE_SLIDE_LIMITS.badge),
    ctaLabel: ctaHref
      ? normalizeOptionalText(input.ctaLabel, HOMEPAGE_SLIDE_LIMITS.ctaLabel)
      : null,
    ctaHref,
    isActive: input.isActive === true,
    sortOrder: normalizeSortOrder(input.sortOrder, 0),
    startsAt,
    endsAt,
    createdAt: typeof input.createdAt === "number" ? input.createdAt : 0,
    updatedAt: typeof input.updatedAt === "number" ? input.updatedAt : 0,
    hasImage,
    willAppearOnHomepage:
      input.isActive === true && hasImage && title.length > 0 && hasValidDateRange && !isExpired,
  };
}

export function buildChampionShowcaseSlide(input: {
  id: string;
  seasonLabel?: MaybeString;
  title?: MaybeString;
  subtitle?: MaybeString;
  championTeamName?: MaybeString;
  imageUrl?: MaybeString;
  webUrl?: MaybeString;
  originalUrl?: MaybeString;
  thumbnailUrl?: MaybeString;
  mobileImageUrl?: MaybeString;
  mobileWebUrl?: MaybeString;
  mobileOriginalUrl?: MaybeString;
  mobileThumbnailUrl?: MaybeString;
  ctaLabel?: MaybeString;
  ctaHref?: MaybeString;
  isActive?: boolean | null;
  sortOrder?: number | string | null;
  createdAt?: number | null;
  updatedAt?: number | null;
}): ChampionShowcaseSlideResolved {
  const championTeamName =
    normalizeOptionalText(input.championTeamName, HOMEPAGE_SLIDE_LIMITS.championTeamName) ?? "";
  const title = championTeamName ? buildChampionShowcaseTitle(championTeamName, input.title) : "";
  const imageUrl = normalizeOptionalText(input.imageUrl, HOMEPAGE_SLIDE_LIMITS.ctaHref);
  const mobileImageUrl = normalizeOptionalText(input.mobileImageUrl, HOMEPAGE_SLIDE_LIMITS.ctaHref);
  const ctaHref = normalizeHomepageCtaHref(input.ctaHref);
  const hasImage = hasRenderableImageUrl(imageUrl);

  return {
    id: input.id,
    seasonLabel: normalizeOptionalText(input.seasonLabel, HOMEPAGE_SLIDE_LIMITS.seasonLabel) ?? "",
    title,
    subtitle: normalizeOptionalText(input.subtitle, HOMEPAGE_SLIDE_LIMITS.subtitle),
    championTeamName,
    imageUrl,
    mobileImageUrl,
    webUrl: normalizeOptionalText(input.webUrl, HOMEPAGE_SLIDE_LIMITS.ctaHref) || imageUrl,
    originalUrl:
      normalizeOptionalText(input.originalUrl, HOMEPAGE_SLIDE_LIMITS.ctaHref) || imageUrl,
    thumbnailUrl:
      normalizeOptionalText(input.thumbnailUrl, HOMEPAGE_SLIDE_LIMITS.ctaHref) || imageUrl,
    mobileWebUrl:
      normalizeOptionalText(input.mobileWebUrl, HOMEPAGE_SLIDE_LIMITS.ctaHref) || mobileImageUrl,
    mobileOriginalUrl:
      normalizeOptionalText(input.mobileOriginalUrl, HOMEPAGE_SLIDE_LIMITS.ctaHref) ||
      mobileImageUrl,
    mobileThumbnailUrl:
      normalizeOptionalText(input.mobileThumbnailUrl, HOMEPAGE_SLIDE_LIMITS.ctaHref) ||
      mobileImageUrl,
    ctaLabel: ctaHref
      ? normalizeOptionalText(input.ctaLabel, HOMEPAGE_SLIDE_LIMITS.ctaLabel)
      : null,
    ctaHref,
    isActive: input.isActive === true,
    sortOrder: normalizeSortOrder(input.sortOrder, 0),
    createdAt: typeof input.createdAt === "number" ? input.createdAt : 0,
    updatedAt: typeof input.updatedAt === "number" ? input.updatedAt : 0,
    hasImage,
    willAppearOnHomepage:
      input.isActive === true &&
      hasImage &&
      championTeamName.length > 0 &&
      title.length > 0 &&
      normalizeOptionalText(input.seasonLabel, HOMEPAGE_SLIDE_LIMITS.seasonLabel) !== null,
  };
}

export function sortSlidesByOrder<
  T extends { sortOrder: number; createdAt?: number; updatedAt?: number },
>(slides: T[]): T[] {
  return [...slides].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    const createdA = a.createdAt ?? a.updatedAt ?? 0;
    const createdB = b.createdAt ?? b.updatedAt ?? 0;
    return createdA - createdB;
  });
}

export function selectPublicUpcomingEvents(
  slides: Array<UpcomingEventSlideResolved | null | undefined> | null | undefined,
  now = Date.now(),
): UpcomingEventSlideResolved[] {
  const list = Array.isArray(slides) ? slides : [];
  return sortSlidesByOrder(
    list
      .filter((slide): slide is UpcomingEventSlideResolved => Boolean(slide))
      .map((slide) => buildUpcomingEventSlide(slide, now))
      .filter((slide) => slide.willAppearOnHomepage),
  );
}

export function selectPublicChampionShowcases(
  slides: Array<ChampionShowcaseSlideResolved | null | undefined> | null | undefined,
): ChampionShowcaseSlideResolved[] {
  const list = Array.isArray(slides) ? slides : [];
  return sortSlidesByOrder(
    list
      .filter((slide): slide is ChampionShowcaseSlideResolved => Boolean(slide))
      .map((slide) => buildChampionShowcaseSlide(slide))
      .filter((slide) => slide.willAppearOnHomepage),
  );
}

export function nextSlideSortOrder<T extends { sortOrder: number }>(
  slides: T[] | null | undefined,
): number {
  const list = Array.isArray(slides) ? slides : [];
  return list.reduce((max, slide) => Math.max(max, slide.sortOrder), 0) + 1;
}

export function reorderSlidesByIds<T extends { id: string; sortOrder: number }>(
  slides: T[],
  orderedIds: string[],
): T[] {
  const byId = new Map(slides.map((slide) => [slide.id, slide]));
  const untouchedIds = sortSlidesByOrder(slides)
    .map((slide) => slide.id)
    .filter((id) => !orderedIds.includes(id));
  const finalOrder = [...orderedIds, ...untouchedIds].filter(
    (id, index, all) => byId.has(id) && all.indexOf(id) === index,
  );

  return finalOrder.map((id, index) => ({
    ...byId.get(id)!,
    sortOrder: index + 1,
  }));
}

export function toggleSlideActive<T extends { id: string; isActive: boolean }>(
  slides: T[],
  id: string,
  nextValue?: boolean,
): T[] {
  return slides.map((slide) =>
    slide.id === id
      ? {
          ...slide,
          isActive: typeof nextValue === "boolean" ? nextValue : !slide.isActive,
        }
      : slide,
  );
}
