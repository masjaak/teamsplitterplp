import type { QueryCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import type { AdminTokenArgs } from "./communityHandlerTypes";
import {
  buildBaseSettingsResponse,
  getCommunitySettingsRow,
  resolveChampionShowcaseSlides,
  resolveStorageUrl,
  resolveUpcomingEventSlides,
} from "./communityShared";
import {
  selectPublicChampionShowcases,
  selectPublicUpcomingEvents,
} from "../src/lib/homepage-slides";

export const getCommunitySettingsHandler = async (ctx: QueryCtx) => {
  const row = await getCommunitySettingsRow(ctx);
  const [heroImageUrl, championPhotoUrl, upcomingEvents, championShowcases] = await Promise.all([
    resolveStorageUrl(ctx, row?.heroImageStorageId),
    resolveStorageUrl(ctx, row?.championPhotoStorageId),
    resolveUpcomingEventSlides(ctx, row?.upcomingEvents),
    resolveChampionShowcaseSlides(ctx, row?.championShowcases),
  ]);

  return {
    ...buildBaseSettingsResponse(row, heroImageUrl, championPhotoUrl),
    upcomingEvents: selectPublicUpcomingEvents(upcomingEvents),
    championShowcases: selectPublicChampionShowcases(championShowcases),
  };
};

export const getAdminCommunitySettingsHandler = async (
  ctx: QueryCtx,
  { adminToken }: AdminTokenArgs,
) => {
  await requireAdminCapability(ctx, adminToken, "community_settings");

  const row = await getCommunitySettingsRow(ctx);
  const [heroImageUrl, championPhotoUrl, upcomingEvents, championShowcases] = await Promise.all([
    resolveStorageUrl(ctx, row?.heroImageStorageId),
    resolveStorageUrl(ctx, row?.championPhotoStorageId),
    resolveUpcomingEventSlides(ctx, row?.upcomingEvents),
    resolveChampionShowcaseSlides(ctx, row?.championShowcases),
  ]);

  return {
    ...buildBaseSettingsResponse(row, heroImageUrl, championPhotoUrl),
    upcomingEvents,
    championShowcases,
  };
};
