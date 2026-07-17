export const UPCOMING_EVENT_SECTION_KEY = "upcoming_event" as const;

export const LEGACY_UPCOMING_EVENT_SLIDES = [
  {
    slideKey: "upcoming_event_charity_match",
    label: "Banner Charity Match",
    description: "Upload banner landscape untuk event Charity Match.",
    altText: "Banner Charity Match Pak Login Pak",
    caption: "Fun Match Amal Bareng Tim ANOMALI",
    sortOrder: 0,
  },
  {
    slideKey: "upcoming_event_perang_bintang",
    label: "Banner Perang Bintang",
    description: "Upload banner landscape untuk event Perang Bintang.",
    altText: "Banner Perang Bintang Pak Login Pak",
    caption: "Season 1 Champion vs Season 2 Champion",
    sortOrder: 1,
  },
] as const;

const LEGACY_KEYS = new Set<string>(LEGACY_UPCOMING_EVENT_SLIDES.map((slide) => slide.slideKey));

export type UpcomingEventSlideLike = {
  id: string;
  slotKey: string;
  slideKey?: string;
  sectionKey?: string;
  section?: string;
  label: string;
  description?: string;
  altText: string;
  caption?: string | null;
  isActive: boolean;
  sortOrder?: number;
  createdAt: number;
  updatedAt: number;
  hasImage: boolean;
  imageUrl?: string | null;
  mobileImageUrl?: string | null;
};

export type PublicUpcomingEventSlide = {
  id: string;
  slideKey: string;
  label: string;
  description: string;
  altText: string;
  caption: string | null;
  imageUrl: string | null;
  mobileImageUrl: string | null;
  title: string;
  subtitle: string | null;
  desktopImageUrl: string | null;
  isActive: true;
  order: number;
  actionUrl: string | null;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
};

export function normalizePublicUpcomingEventSlide(
  slide: UpcomingEventSlideLike,
): PublicUpcomingEventSlide {
  const slideKey = slide.slideKey ?? slide.slotKey;
  return {
    id: slideKey,
    slideKey,
    label: slide.label,
    description: slide.description ?? "",
    altText: slide.altText,
    caption: slide.caption ?? null,
    imageUrl: slide.imageUrl ?? null,
    mobileImageUrl: slide.mobileImageUrl ?? null,
    title: slide.label,
    subtitle: slide.description?.trim() || slide.caption?.trim() || null,
    desktopImageUrl: slide.imageUrl ?? null,
    isActive: true,
    order: slide.sortOrder ?? 0,
    actionUrl: null,
    sortOrder: slide.sortOrder ?? 0,
    createdAt: slide.createdAt,
    updatedAt: slide.updatedAt,
  };
}

export function isUpcomingEventSlide(
  slide: Pick<UpcomingEventSlideLike, "slotKey" | "slideKey" | "sectionKey">,
) {
  return (
    slide.sectionKey === UPCOMING_EVENT_SECTION_KEY ||
    LEGACY_KEYS.has(slide.slideKey ?? "") ||
    LEGACY_KEYS.has(slide.slotKey)
  );
}

function normalizedOrder(slide: UpcomingEventSlideLike) {
  if (typeof slide.sortOrder === "number" && Number.isFinite(slide.sortOrder)) {
    return slide.sortOrder;
  }
  const legacyIndex = LEGACY_UPCOMING_EVENT_SLIDES.findIndex(
    (item) => item.slideKey === (slide.slideKey ?? slide.slotKey),
  );
  return legacyIndex >= 0 ? legacyIndex : Number.MAX_SAFE_INTEGER;
}

export function sortUpcomingEventSlides<T extends UpcomingEventSlideLike>(
  slides: readonly T[] | undefined,
) {
  return [...(slides ?? [])].sort((left, right) => {
    const orderDelta = normalizedOrder(left) - normalizedOrder(right);
    if (orderDelta !== 0) return orderDelta;
    const createdDelta = (left.createdAt ?? 0) - (right.createdAt ?? 0);
    if (createdDelta !== 0) return createdDelta;
    return left.id.localeCompare(right.id);
  });
}

export function selectPublicUpcomingEventSlides<T extends UpcomingEventSlideLike>(
  slides: readonly T[] | undefined,
) {
  return sortUpcomingEventSlides(slides)
    .filter(
      (slide) =>
        slide.isActive === true &&
        slide.hasImage === true &&
        typeof slide.imageUrl === "string" &&
        slide.imageUrl.trim().length > 0,
    )
    .slice(0, 8);
}

export function canActivateUpcomingEventSlide(
  slide: Pick<UpcomingEventSlideLike, "label" | "altText" | "hasImage">,
): { ok: true } | { ok: false; reason: string } {
  if (!slide.label.trim()) return { ok: false, reason: "Slot label wajib diisi sebelum aktivasi." };
  if (!slide.altText.trim()) return { ok: false, reason: "Alt text wajib diisi sebelum aktivasi." };
  if (!slide.hasImage) return { ok: false, reason: "Upload banner sebelum aktivasi." };
  return { ok: true };
}

export function reorderUpcomingEventSlides<T extends UpcomingEventSlideLike>(
  slides: readonly T[],
  orderedIds: readonly string[],
) {
  const byId = new Map(slides.map((slide) => [slide.id, slide]));
  if (
    orderedIds.length !== slides.length ||
    new Set(orderedIds).size !== slides.length ||
    orderedIds.some((id) => !byId.has(id))
  ) {
    throw new Error("Urutan slide harus memuat setiap slide tepat satu kali.");
  }
  return orderedIds.map((id, sortOrder) => ({ ...byId.get(id)!, sortOrder }));
}

export function buildUpcomingEventInitializationPlan(slides: readonly UpcomingEventSlideLike[]) {
  const relevant = slides.filter(isUpcomingEventSlide);
  const toPatch: Array<{
    id: string;
    slideKey: string;
    sectionKey: typeof UPCOMING_EVENT_SECTION_KEY;
    sortOrder: number;
  }> = [];
  const toCreate: Array<{
    slideKey: string;
    sectionKey: typeof UPCOMING_EVENT_SECTION_KEY;
    label: string;
    description: string;
    altText: string;
    caption: string;
    sortOrder: number;
  }> = [];

  for (const legacy of LEGACY_UPCOMING_EVENT_SLIDES) {
    const existing = relevant.find(
      (slide) => slide.slideKey === legacy.slideKey || slide.slotKey === legacy.slideKey,
    );
    if (!existing) {
      toCreate.push({ ...legacy, sectionKey: UPCOMING_EVENT_SECTION_KEY });
      continue;
    }
    if (
      existing.slideKey !== legacy.slideKey ||
      existing.sectionKey !== UPCOMING_EVENT_SECTION_KEY ||
      existing.sortOrder !== legacy.sortOrder
    ) {
      toPatch.push({
        id: existing.id,
        slideKey: legacy.slideKey,
        sectionKey: UPCOMING_EVENT_SECTION_KEY,
        sortOrder: legacy.sortOrder,
      });
    }
  }

  return { toPatch, toCreate };
}
