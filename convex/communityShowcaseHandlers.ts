import { requireAdminCapability } from "./admin_auth";
import type { MutationCtx } from "./_generated/server";
import type {
  AdminSlideIdArgs,
  AdminSlideOrderArgs,
  AdminSlideToggleArgs,
  CreateChampionShowcaseSlideArgs,
  UpdateChampionShowcaseSlideArgs,
} from "./communityHandlerTypes";
import {
  deleteStorageIds,
  ensureCommunitySettingsRow,
  findChampionShowcaseSlide,
  normalizeChampionShowcaseRecord,
} from "./communityShared";
import {
  nextSlideSortOrder,
  reorderSlidesByIds,
  sortSlidesByOrder,
  toggleSlideActive,
} from "../src/lib/homepage-slides";

declare const crypto: { randomUUID(): string };

export const createChampionShowcaseSlideHandler = async (
  ctx: MutationCtx,
  args: CreateChampionShowcaseSlideArgs,
) => {
  await requireAdminCapability(ctx, args.adminToken, "community_settings");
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
};

export const updateChampionShowcaseSlideHandler = async (
  ctx: MutationCtx,
  args: UpdateChampionShowcaseSlideArgs,
) => {
  await requireAdminCapability(ctx, args.adminToken, "community_settings");
  const row = await ensureCommunitySettingsRow(ctx);
  const slides = row.championShowcases ?? [];
  const existing = findChampionShowcaseSlide(slides, args.id);
  const now = Date.now();

  const nextImageStorageId =
    args.imageStorageId === undefined
      ? existing.imageStorageId
      : (args.imageStorageId ?? undefined);
  const nextMobileImageStorageId =
    args.mobileImageStorageId === undefined
      ? existing.mobileImageStorageId
      : (args.mobileImageStorageId ?? undefined);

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
};

export const deleteChampionShowcaseSlideHandler = async (
  ctx: MutationCtx,
  args: AdminSlideIdArgs,
) => {
  await requireAdminCapability(ctx, args.adminToken, "community_settings");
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
};

export const reorderChampionShowcaseSlidesHandler = async (
  ctx: MutationCtx,
  args: AdminSlideOrderArgs,
) => {
  await requireAdminCapability(ctx, args.adminToken, "community_settings");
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
};

export const toggleChampionShowcaseSlideHandler = async (
  ctx: MutationCtx,
  args: AdminSlideToggleArgs,
) => {
  await requireAdminCapability(ctx, args.adminToken, "community_settings");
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
};
