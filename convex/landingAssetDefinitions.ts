export const LANDING_SLOT_KEYS = [
  "hero_visual",
  "upcoming_event_charity_match",
  "upcoming_event_perang_bintang",
  "community_visual",
  "mabar_moment_visual",
  "tournament_visual",
  "app_preview_visual",
  "community_editorial_visual",
  "photo_story_visual",
] as const;

export type LandingSlotKey = (typeof LANDING_SLOT_KEYS)[number];

export const LANDING_SECTION_ORDER = [
  "Hero",
  "Upcoming Event",
  "Community",
  "Mabar / Turnamen",
  "PLP Apps",
] as const;

export const SLOT_DEFAULTS: Record<
  LandingSlotKey,
  {
    label: string;
    section: string;
    description: string;
    recommendedRatio: string;
    helperText: string;
    isRequired: boolean;
    altText: string;
    caption: string;
    isActive: boolean;
  }
> = {
  hero_visual: {
    label: "Hero Visual",
    section: "Hero",
    description: "Visual utama di first viewport public landing page.",
    recommendedRatio: "16:9",
    helperText: "Upload visual komunitas atau app yang kuat untuk area hero.",
    isRequired: true,
    altText: "Visual komunitas Pak Login Pak",
    caption: "Visual utama landing page.",
    isActive: true,
  },
  community_visual: {
    label: "Community Visual",
    section: "Community",
    description: "Foto komunitas bapak-bapak, event, atau momen mabar.",
    recommendedRatio: "4:3",
    helperText: "Upload foto komunitas, event, atau mockup visual PLP.",
    isRequired: false,
    altText: "Foto komunitas Pak Login Pak",
    caption: "Momen komunitas dan member PLP.",
    isActive: true,
  },
  mabar_moment_visual: {
    label: "Mabar Moment Visual",
    section: "Mabar / Turnamen",
    description: "Visual mabar reguler atau sparring komunitas.",
    recommendedRatio: "16:10",
    helperText: "Upload foto mabar atau suasana match night.",
    isRequired: false,
    altText: "Momen turnamen Pak Login Pak",
    caption: "Momen mabar komunitas.",
    isActive: true,
  },
  tournament_visual: {
    label: "Tournament Visual",
    section: "Mabar / Turnamen",
    description: "Visual khusus turnamen, bracket, atau champion moment.",
    recommendedRatio: "16:10",
    helperText: "Upload momen turnamen, final, atau highlight kompetisi.",
    isRequired: false,
    altText: "Momen turnamen Pak Login Pak",
    caption: "Mabar, sparring, atau turnamen komunitas.",
    isActive: true,
  },
  app_preview_visual: {
    label: "App Preview Visual",
    section: "PLP Apps",
    description: "Preview interface atau experience PLP Apps.",
    recommendedRatio: "4:3",
    helperText: "Upload screenshot/mockup PLP Apps yang jelas dan tidak mengandung data pribadi.",
    isRequired: false,
    altText: "Preview PLP Apps",
    caption: "Cuplikan pengalaman aplikasi PLP.",
    isActive: true,
  },
  community_editorial_visual: {
    label: "Landing: Foto Kenal PLP",
    section: "Community",
    description: "Foto di section \"Main bareng. Cerita panjang.\" pada landing page.",
    recommendedRatio: "16:9",
    helperText:
      "Kosong = foto arsip Ngobrol Santai tetap tampil. Isi caption sendiri bila perlu; tanpa caption tidak ada keterangan foto.",
    isRequired: false,
    altText: "Foto komunitas Pak Login Pak",
    caption: "",
    isActive: true,
  },
  photo_story_visual: {
    label: "Landing: Cerita Foto",
    section: "Community",
    description: "Galeri cerita foto di landing page (maksimal 2 foto aktif).",
    recommendedRatio: "16:9",
    helperText:
      "Kosong = galeri tetap kosong. Caption tiap foto menjadi judul cerita; tanpa caption, alt text dipakai.",
    isRequired: false,
    altText: "Foto kegiatan komunitas Pak Login Pak",
    caption: "",
    isActive: true,
  },
  upcoming_event_charity_match: {
    label: "Banner Charity Match",
    section: "Upcoming Event",
    description: "Upload banner landscape untuk event Charity Match.",
    recommendedRatio: "16:7",
    helperText: "Upload banner Charity Match dengan ruang aman untuk title dan overlay.",
    isRequired: false,
    altText: "Banner Charity Match Pak Login Pak",
    caption: "Fun Match Amal Bareng Tim ANOMALI",
    isActive: true,
  },
  upcoming_event_perang_bintang: {
    label: "Banner Perang Bintang",
    section: "Upcoming Event",
    description: "Upload banner landscape untuk event Perang Bintang.",
    recommendedRatio: "16:7",
    helperText: "Upload banner Perang Bintang dengan visual lebih intense dan tetap terbaca.",
    isRequired: false,
    altText: "Banner Perang Bintang Pak Login Pak",
    caption: "Season 1 Champion vs Season 2 Champion",
    isActive: true,
  },
};

export const LEGACY_SLOT_ALIASES: Record<string, LandingSlotKey> = {
  hero: "hero_visual",
  community: "community_visual",
  tournament: "tournament_visual",
  apps: "app_preview_visual",
  spotlight: "tournament_visual",
};

export const PUBLIC_SLOT_ALIASES: Partial<Record<LandingSlotKey, string>> = {
  hero_visual: "hero",
  community_visual: "community",
  mabar_moment_visual: "mabar",
  tournament_visual: "tournament",
  app_preview_visual: "apps",
};

export type LandingAssetImageLike = {
  storageId?: unknown;
  imageUrl?: string;
  resolvedUrl?: string;
  sortOrder?: number;
  isActive?: boolean;
};

export type LandingAssetRowLike = {
  slotKey: string;
  label?: string;
  section?: string;
  description?: string;
  recommendedRatio?: string;
  helperText?: string;
  isRequired?: boolean;
  altText?: string;
  caption?: string;
  storageId?: unknown;
  imageUrl?: string;
  resolvedUrl?: string;
  images?: LandingAssetImageLike[];
  isActive?: boolean;
  updatedAt?: number;
  createdAt?: number;
};

export type MergedLandingAssetRow<T extends LandingAssetRowLike = LandingAssetRowLike> = {
  slotKey: LandingSlotKey;
  legacySlotKey?: string;
  defaults: (typeof SLOT_DEFAULTS)[LandingSlotKey];
  row?: T;
  label: string;
  section: string;
  description: string;
  recommendedRatio: string;
  helperText: string;
  isRequired: boolean;
  altText: string;
  caption: string;
  isActive: boolean;
  hasImage: boolean;
};

export function normalizeSlotKey(slotKey: string) {
  return LEGACY_SLOT_ALIASES[slotKey] ?? slotKey;
}

export function cleanDirectImageUrl(value: unknown) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") || trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    return trimmed;
  }
  return null;
}

export function landingAssetRowHasImage(row: LandingAssetRowLike | undefined) {
  if (!row) return false;
  if (row.storageId || cleanDirectImageUrl(row.imageUrl) || cleanDirectImageUrl(row.resolvedUrl)) {
    return true;
  }
  return Boolean(
    row.images?.some(
      (image) =>
        image.isActive !== false &&
        (image.storageId ||
          cleanDirectImageUrl(image.imageUrl) ||
          cleanDirectImageUrl(image.resolvedUrl)),
    ),
  );
}

function rowScore(row: LandingAssetRowLike, slotKey: LandingSlotKey) {
  return (
    (landingAssetRowHasImage(row) ? 1000 : 0) +
    (row.isActive ? 100 : 0) +
    (row.slotKey === slotKey ? 10 : 0) +
    Math.min(row.updatedAt ?? row.createdAt ?? 0, 9_999_999_999)
  );
}

export function pickBestLandingAssetRow<T extends LandingAssetRowLike>(
  current: T | undefined,
  candidate: T,
  slotKey: LandingSlotKey,
) {
  if (!current) return candidate;
  return rowScore(candidate, slotKey) > rowScore(current, slotKey) ? candidate : current;
}

export function buildLandingAssetRowMap<T extends LandingAssetRowLike>(rows: readonly T[]) {
  const bySlot = new Map<LandingSlotKey, T>();
  for (const row of rows) {
    const normalized = normalizeSlotKey(row.slotKey);
    if (!LANDING_SLOT_KEYS.includes(normalized as LandingSlotKey)) continue;
    const slotKey = normalized as LandingSlotKey;
    bySlot.set(slotKey, pickBestLandingAssetRow(bySlot.get(slotKey), row, slotKey));
  }
  return bySlot;
}

export function mergeLandingAssetRows<T extends LandingAssetRowLike>(rows: readonly T[]) {
  const bySlot = buildLandingAssetRowMap(rows);
  return LANDING_SLOT_KEYS.map<MergedLandingAssetRow<T>>((slotKey) => {
    const row = bySlot.get(slotKey);
    const defaults = SLOT_DEFAULTS[slotKey];
    return {
      slotKey,
      legacySlotKey: PUBLIC_SLOT_ALIASES[slotKey],
      defaults,
      row,
      label: row?.label ?? defaults.label,
      section: row?.section ?? defaults.section,
      description: row?.description ?? defaults.description,
      recommendedRatio: row?.recommendedRatio ?? defaults.recommendedRatio,
      helperText: row?.helperText ?? defaults.helperText,
      isRequired: row?.isRequired ?? defaults.isRequired,
      altText: row?.altText ?? defaults.altText,
      caption: row?.caption ?? defaults.caption,
      isActive: row?.isActive ?? defaults.isActive,
      hasImage: landingAssetRowHasImage(row),
    };
  });
}

export function buildLandingAssetStats<T extends LandingAssetRowLike>(rows: readonly T[]) {
  const mergedRows = mergeLandingAssetRows(rows);
  return {
    totalSlots: mergedRows.length,
    activeSlots: mergedRows.filter((asset) => asset.isActive).length,
    emptySlots: mergedRows.filter((asset) => !asset.hasImage).length,
    emptyRequiredSlots: mergedRows.filter((asset) => asset.isRequired && !asset.hasImage).length,
  };
}

export function sortLandingSections(sections: readonly string[]) {
  const knownOrder = new Map<string, number>(
    LANDING_SECTION_ORDER.map((section, index) => [section, index]),
  );
  return [...sections].sort((left, right) => {
    const leftRank = knownOrder.get(left) ?? LANDING_SECTION_ORDER.length;
    const rightRank = knownOrder.get(right) ?? LANDING_SECTION_ORDER.length;
    if (leftRank !== rightRank) return leftRank - rightRank;
    return left.localeCompare(right);
  });
}
