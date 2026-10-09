import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  getCommunitySettingsHandler,
  getAdminCommunitySettingsHandler,
} from "./communityReadHandlers";
import {
  upsertCommunitySettingsHandler,
  generateCommunityImageUploadUrlHandler,
  setHeroImageHandler,
  clearHeroImageHandler,
  setChampionPhotoHandler,
  clearChampionPhotoHandler,
} from "./communitySettingsHandlers";
import {
  createUpcomingEventSlideHandler,
  updateUpcomingEventSlideHandler,
  deleteUpcomingEventSlideHandler,
  reorderUpcomingEventSlidesHandler,
  toggleUpcomingEventSlideHandler,
} from "./communityUpcomingHandlers";
import {
  createChampionShowcaseSlideHandler,
  updateChampionShowcaseSlideHandler,
  deleteChampionShowcaseSlideHandler,
  reorderChampionShowcaseSlidesHandler,
  toggleChampionShowcaseSlideHandler,
} from "./communityShowcaseHandlers";
export {
  normalizeChampionShowcaseRecord,
  normalizeChampionShowcasesForRead,
  normalizeSocialLinksForRead,
  normalizeUpcomingEventRecord,
  normalizeUpcomingEventsForRead,
} from "./communityShared";

// Queries
// ---------------------------------------------------------------------------

export const getCommunitySettings = query({
  args: {},
  handler: getCommunitySettingsHandler,
});

export const getAdminCommunitySettings = query({
  args: { adminToken: v.string() },
  handler: getAdminCommunitySettingsHandler,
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
  handler: upsertCommunitySettingsHandler,
});

/** Step 1 of image upload — returns one-shot signed URL. */
export const generateCommunityImageUploadUrl = mutation({
  args: { adminToken: v.string() },
  handler: generateCommunityImageUploadUrlHandler,
});

export const setHeroImage = mutation({
  args: {
    adminToken: v.string(),
    storageId: v.id("_storage"),
  },
  handler: setHeroImageHandler,
});

export const clearHeroImage = mutation({
  args: { adminToken: v.string() },
  handler: clearHeroImageHandler,
});

export const setChampionPhoto = mutation({
  args: {
    adminToken: v.string(),
    storageId: v.id("_storage"),
  },
  handler: setChampionPhotoHandler,
});

export const clearChampionPhoto = mutation({
  args: { adminToken: v.string() },
  handler: clearChampionPhotoHandler,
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
  handler: createUpcomingEventSlideHandler,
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
  handler: updateUpcomingEventSlideHandler,
});

export const deleteUpcomingEventSlide = mutation({
  args: {
    adminToken: v.string(),
    id: v.string(),
  },
  handler: deleteUpcomingEventSlideHandler,
});

export const reorderUpcomingEventSlides = mutation({
  args: {
    adminToken: v.string(),
    ids: v.array(v.string()),
  },
  handler: reorderUpcomingEventSlidesHandler,
});

export const toggleUpcomingEventSlide = mutation({
  args: {
    adminToken: v.string(),
    id: v.string(),
    isActive: v.optional(v.boolean()),
  },
  handler: toggleUpcomingEventSlideHandler,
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
  handler: createChampionShowcaseSlideHandler,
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
  handler: updateChampionShowcaseSlideHandler,
});

export const deleteChampionShowcaseSlide = mutation({
  args: {
    adminToken: v.string(),
    id: v.string(),
  },
  handler: deleteChampionShowcaseSlideHandler,
});

export const reorderChampionShowcaseSlides = mutation({
  args: {
    adminToken: v.string(),
    ids: v.array(v.string()),
  },
  handler: reorderChampionShowcaseSlidesHandler,
});

export const toggleChampionShowcaseSlide = mutation({
  args: {
    adminToken: v.string(),
    id: v.string(),
    isActive: v.optional(v.boolean()),
  },
  handler: toggleChampionShowcaseSlideHandler,
});

// Re-export sosmed enum for the frontend admin form.
export { SOSMED_PLATFORMS as COMMUNITY_SOSMED_PLATFORMS } from "./communityShared";
