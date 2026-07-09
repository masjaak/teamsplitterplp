import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireAdmin } from "./admin_auth";

export const LANDING_SLOT_KEYS = [
  "hero_visual",
  "community_visual",
  "mabar_moment_visual",
  "tournament_visual",
  "app_preview_visual",
  "upcoming_event_charity_match",
  "upcoming_event_perang_bintang",
] as const;

const SLOT_DEFAULTS: Record<
  (typeof LANDING_SLOT_KEYS)[number],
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
  upcoming_event_charity_match: {
    label: "Banner Charity Match",
    section: "Upcoming Event",
    description: "Banner landscape untuk slide Charity Match di halaman upcoming event.",
    recommendedRatio: "16:7",
    helperText: "Upload banner Charity Match dengan ruang aman untuk title dan overlay.",
    isRequired: false,
    altText: "Banner Charity Match Pak Login Pak",
    caption: "Banner Charity Match.",
    isActive: true,
  },
  upcoming_event_perang_bintang: {
    label: "Banner Perang Bintang",
    section: "Upcoming Event",
    description: "Banner landscape untuk slide Perang Bintang di halaman upcoming event.",
    recommendedRatio: "16:7",
    helperText: "Upload banner Perang Bintang dengan visual lebih intense dan tetap terbaca.",
    isRequired: false,
    altText: "Banner Perang Bintang Pak Login Pak",
    caption: "Banner Perang Bintang.",
    isActive: true,
  },
};

const LEGACY_SLOT_ALIASES: Record<string, (typeof LANDING_SLOT_KEYS)[number]> = {
  hero: "hero_visual",
  community: "community_visual",
  tournament: "tournament_visual",
  apps: "app_preview_visual",
  spotlight: "tournament_visual",
};

const PUBLIC_SLOT_ALIASES: Record<string, string> = {
  hero_visual: "hero",
  community_visual: "community",
  mabar_moment_visual: "mabar",
  tournament_visual: "tournament",
  app_preview_visual: "apps",
};

function assertSlotKey(slotKey: string): asserts slotKey is (typeof LANDING_SLOT_KEYS)[number] {
  if (!LANDING_SLOT_KEYS.includes(slotKey as (typeof LANDING_SLOT_KEYS)[number])) {
    throw new ConvexError("Slot landing tidak valid.");
  }
}

export function normalizeSlotKey(slotKey: string) {
  return LEGACY_SLOT_ALIASES[slotKey] ?? slotKey;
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

function cleanDirectImageUrl(value: unknown) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") || trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    return trimmed;
  }
  return null;
}

function rowHasImage(row: LandingAssetRow | undefined) {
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

function rowScore(row: LandingAssetRow, slotKey: (typeof LANDING_SLOT_KEYS)[number]) {
  return (
    (rowHasImage(row) ? 1000 : 0) +
    (row.isActive ? 100 : 0) +
    (row.slotKey === slotKey ? 10 : 0) +
    Math.min(row.updatedAt ?? row.createdAt ?? 0, 9_999_999_999)
  );
}

function pickBestSlotRow(
  current: LandingAssetRow | undefined,
  candidate: LandingAssetRow,
  slotKey: (typeof LANDING_SLOT_KEYS)[number],
) {
  if (!current) return candidate;
  return rowScore(candidate, slotKey) > rowScore(current, slotKey) ? candidate : current;
}

function buildSlotRowMap(rows: LandingAssetRow[]) {
  const bySlot = new Map<(typeof LANDING_SLOT_KEYS)[number], LandingAssetRow>();
  for (const row of rows) {
    const normalized = normalizeSlotKey(row.slotKey);
    if (!LANDING_SLOT_KEYS.includes(normalized as (typeof LANDING_SLOT_KEYS)[number])) continue;
    const slotKey = normalized as (typeof LANDING_SLOT_KEYS)[number];
    bySlot.set(slotKey, pickBestSlotRow(bySlot.get(slotKey), row, slotKey));
  }
  return bySlot;
}

async function buildPublicImages(
  ctx: Parameters<typeof resolveAssetUrl>[0],
  row: LandingAssetRow | undefined,
  defaults: (typeof SLOT_DEFAULTS)[(typeof LANDING_SLOT_KEYS)[number]],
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
    const rows = await ctx.db
      .query("landingImageAssets")
      .withIndex("by_isActive", (q) => q.eq("isActive", true))
      .collect();

    const bySlot = buildSlotRowMap(rows as LandingAssetRow[]);

    const publicRows = await Promise.all(
      LANDING_SLOT_KEYS.map(async (slotKey) => {
        const row = bySlot.get(slotKey);
        const defaults = SLOT_DEFAULTS[slotKey];
        const images = await buildPublicImages(ctx, row, defaults);
        if (images.length === 0) return null;
        if (!row) return null;
        return {
          slotKey,
          legacySlotKey: PUBLIC_SLOT_ALIASES[slotKey],
          title: row.label || defaults.label,
          label: row.label || defaults.label,
          section: row.section ?? defaults.section,
          altText: row.altText || defaults.altText,
          caption: row.caption ?? null,
          active: row.isActive,
          imageUrl: images[0].imageUrl,
          images,
          updatedAt: row.updatedAt,
        };
      }),
    );

    return publicRows.filter(Boolean);
  },
});

export const listAdmin = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const rows = await ctx.db.query("landingImageAssets").collect();
    const bySlot = buildSlotRowMap(rows as LandingAssetRow[]);

    return await Promise.all(
      LANDING_SLOT_KEYS.map(async (slotKey) => {
        const row = bySlot.get(slotKey);
        const defaults = SLOT_DEFAULTS[slotKey];
        const images = await buildPublicImages(ctx, row, defaults);
        return {
          _id: row ? String(row._id) : null,
          slotKey,
          title: row?.label ?? defaults.label,
          label: row?.label ?? defaults.label,
          section: row?.section ?? defaults.section,
          description: row?.description ?? defaults.description,
          recommendedRatio: row?.recommendedRatio ?? defaults.recommendedRatio,
          helperText: row?.helperText ?? defaults.helperText,
          isRequired: row?.isRequired ?? defaults.isRequired,
          altText: row?.altText ?? defaults.altText,
          caption: row?.caption ?? defaults.caption,
          isActive: row?.isActive ?? defaults.isActive,
          imageUrl: images[0]?.imageUrl ?? null,
          images,
          hasImage: images.length > 0,
          sliderActive: images.length > 1,
          updatedAt: row?.updatedAt ?? null,
        };
      }),
    );
  },
});

export const health = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const rows = await ctx.db.query("landingImageAssets").collect();
    const bySlot = new Map<string, (typeof rows)[number]>();
    for (const row of rows) {
      const normalized = normalizeSlotKey(row.slotKey);
      if (!bySlot.has(normalized)) bySlot.set(normalized, row);
    }

    const emptySlots = LANDING_SLOT_KEYS.filter((slotKey) => {
      const row = bySlot.get(slotKey);
      return !row?.storageId && !row?.images?.some((image) => image.isActive);
    });
    const emptyRequiredSlots = emptySlots.filter((slotKey) => SLOT_DEFAULTS[slotKey].isRequired);
    const activeSlots = LANDING_SLOT_KEYS.filter((slotKey) => {
      const row = bySlot.get(slotKey);
      return Boolean(
        (row?.storageId || row?.images?.some((image) => image.isActive)) && row.isActive,
      );
    });

    return {
      totalSlots: LANDING_SLOT_KEYS.length,
      activeSlots: activeSlots.length,
      emptySlots: emptySlots.length,
      emptyRequiredSlots: emptyRequiredSlots.length,
    };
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
        (current, row) => pickBestSlotRow(current, row, slotKey),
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
        (current, row) => pickBestSlotRow(current, row, slotKey),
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
