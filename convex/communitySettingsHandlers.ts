import type { MutationCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import type {
  AdminTokenArgs,
  SetCommunityImageArgs,
  UpsertCommunitySettingsArgs,
} from "./communityHandlerTypes";
import {
  deleteStorageIds,
  ensureCommunitySettingsRow,
  getCommunitySettingsRow,
  validateAdminWhatsappNumber,
  validateSocialLinks,
} from "./communityShared";

export const upsertCommunitySettingsHandler = async (
  ctx: MutationCtx,
  args: UpsertCommunitySettingsArgs,
) => {
  await requireAdminCapability(ctx, args.adminToken, "community_settings");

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
};

export const generateCommunityImageUploadUrlHandler = async (
  ctx: MutationCtx,
  { adminToken }: AdminTokenArgs,
) => {
  await requireAdminCapability(ctx, adminToken, "community_settings");
  return await ctx.storage.generateUploadUrl();
};

export const setHeroImageHandler = async (
  ctx: MutationCtx,
  { adminToken, storageId }: SetCommunityImageArgs,
) => {
  await requireAdminCapability(ctx, adminToken, "community_settings");
  const existing = await ensureCommunitySettingsRow(ctx);
  const previous = existing.heroImageStorageId;
  const now = Date.now();

  await ctx.db.patch(existing._id, {
    heroImageStorageId: storageId,
    updatedAt: now,
  });
  await deleteStorageIds(ctx, [previous && previous !== storageId ? previous : undefined]);
  return { id: existing._id };
};

export const clearHeroImageHandler = async (ctx: MutationCtx, { adminToken }: AdminTokenArgs) => {
  await requireAdminCapability(ctx, adminToken, "community_settings");
  const existing = await getCommunitySettingsRow(ctx);
  if (!existing || !existing.heroImageStorageId) return null;
  const previous = existing.heroImageStorageId;
  await ctx.db.patch(existing._id, {
    heroImageStorageId: undefined,
    updatedAt: Date.now(),
  });
  await deleteStorageIds(ctx, [previous]);
  return null;
};

export const setChampionPhotoHandler = async (
  ctx: MutationCtx,
  { adminToken, storageId }: SetCommunityImageArgs,
) => {
  await requireAdminCapability(ctx, adminToken, "community_settings");
  const existing = await ensureCommunitySettingsRow(ctx);
  const previous = existing.championPhotoStorageId;
  const now = Date.now();

  await ctx.db.patch(existing._id, {
    championPhotoStorageId: storageId,
    updatedAt: now,
  });
  await deleteStorageIds(ctx, [previous && previous !== storageId ? previous : undefined]);
  return { id: existing._id };
};

export const clearChampionPhotoHandler = async (
  ctx: MutationCtx,
  { adminToken }: AdminTokenArgs,
) => {
  await requireAdminCapability(ctx, adminToken, "community_settings");
  const existing = await getCommunitySettingsRow(ctx);
  if (!existing || !existing.championPhotoStorageId) return null;
  const previous = existing.championPhotoStorageId;
  await ctx.db.patch(existing._id, {
    championPhotoStorageId: undefined,
    updatedAt: Date.now(),
  });
  await deleteStorageIds(ctx, [previous]);
  return null;
};
