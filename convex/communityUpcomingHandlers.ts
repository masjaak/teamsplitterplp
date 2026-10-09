import { requireAdminCapability } from "./admin_auth";
import type { MutationCtx } from "./_generated/server";
import type {
  AdminSlideIdArgs,
  AdminSlideOrderArgs,
  AdminSlideToggleArgs,
  CreateUpcomingEventSlideArgs,
  UpdateUpcomingEventSlideArgs,
} from "./communityHandlerTypes";
import {
  deleteStorageIds,
  ensureCommunitySettingsRow,
  findUpcomingEventSlide,
  normalizeUpcomingEventRecord,
} from "./communityShared";
import {
  nextSlideSortOrder,
  reorderSlidesByIds,
  sortSlidesByOrder,
  toggleSlideActive,
} from "../src/lib/homepage-slides";

declare const crypto: { randomUUID(): string };

export const createUpcomingEventSlideHandler = async (
  ctx: MutationCtx,
  args: CreateUpcomingEventSlideArgs,
) => {
  await requireAdminCapability(ctx, args.adminToken, "community_settings");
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
};

export const updateUpcomingEventSlideHandler = async (
  ctx: MutationCtx,
  args: UpdateUpcomingEventSlideArgs,
) => {
  await requireAdminCapability(ctx, args.adminToken, "community_settings");
  const row = await ensureCommunitySettingsRow(ctx);
  const slides = row.upcomingEvents ?? [];
  const existing = findUpcomingEventSlide(slides, args.id);
  const now = Date.now();

  const nextImageStorageId =
    args.imageStorageId === undefined
      ? existing.imageStorageId
      : (args.imageStorageId ?? undefined);
  const nextMobileImageStorageId =
    args.mobileImageStorageId === undefined
      ? existing.mobileImageStorageId
      : (args.mobileImageStorageId ?? undefined);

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
};

export const deleteUpcomingEventSlideHandler = async (ctx: MutationCtx, args: AdminSlideIdArgs) => {
  await requireAdminCapability(ctx, args.adminToken, "community_settings");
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
};

export const reorderUpcomingEventSlidesHandler = async (
  ctx: MutationCtx,
  args: AdminSlideOrderArgs,
) => {
  await requireAdminCapability(ctx, args.adminToken, "community_settings");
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
};

export const toggleUpcomingEventSlideHandler = async (
  ctx: MutationCtx,
  args: AdminSlideToggleArgs,
) => {
  await requireAdminCapability(ctx, args.adminToken, "community_settings");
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
};
