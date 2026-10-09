import type { Id } from "./_generated/dataModel";

export type AdminTokenArgs = { adminToken: string };
export type AdminSlideIdArgs = AdminTokenArgs & { id: string };
export type AdminSlideOrderArgs = AdminTokenArgs & { ids: string[] };
export type AdminSlideToggleArgs = AdminSlideIdArgs & { isActive?: boolean };

export type CommunitySocialLinkInput = { platform: string; username: string; url: string };

export type UpsertCommunitySettingsArgs = AdminTokenArgs & {
  introText?: string;
  sosmedLinks?: CommunitySocialLinkInput[];
  adminWhatsappNumber?: string;
  championTeamName?: string;
  championCaption?: string;
};

export type SetCommunityImageArgs = AdminTokenArgs & { storageId: Id<"_storage"> };

export type CreateUpcomingEventSlideArgs = AdminTokenArgs & {
  title?: string;
  subtitle?: string;
  imageStorageId?: Id<"_storage">;
  mobileImageStorageId?: Id<"_storage">;
  badge?: string;
  ctaLabel?: string;
  ctaHref?: string;
  isActive?: boolean;
  sortOrder?: number;
  startsAt?: number;
  endsAt?: number;
};

export type UpdateUpcomingEventSlideArgs = AdminSlideIdArgs & {
  title?: string;
  subtitle?: string | null;
  imageStorageId?: Id<"_storage"> | null;
  mobileImageStorageId?: Id<"_storage"> | null;
  badge?: string | null;
  ctaLabel?: string | null;
  ctaHref?: string | null;
  isActive?: boolean;
  sortOrder?: number;
  startsAt?: number | null;
  endsAt?: number | null;
};

export type CreateChampionShowcaseSlideArgs = AdminTokenArgs & {
  seasonLabel?: string;
  title?: string;
  subtitle?: string;
  championTeamName?: string;
  imageStorageId?: Id<"_storage">;
  mobileImageStorageId?: Id<"_storage">;
  ctaLabel?: string;
  ctaHref?: string;
  isActive?: boolean;
  sortOrder?: number;
};

export type UpdateChampionShowcaseSlideArgs = AdminSlideIdArgs & {
  seasonLabel?: string;
  title?: string | null;
  subtitle?: string | null;
  championTeamName?: string;
  imageStorageId?: Id<"_storage"> | null;
  mobileImageStorageId?: Id<"_storage"> | null;
  ctaLabel?: string | null;
  ctaHref?: string | null;
  isActive?: boolean;
  sortOrder?: number;
};
