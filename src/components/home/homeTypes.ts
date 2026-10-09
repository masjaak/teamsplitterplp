export type CommunitySettings = {
  heroImageUrl: string | null;
  introText: string | null;
  sosmedLinks: Array<{ platform: string; username: string; url: string }>;
  championPhotoUrl: string | null;
  championTeamName: string | null;
  championCaption: string | null;
  championShowcases?: HomeChampionShowcaseSlide[] | null;
};

export type HomeUpcomingEventSlide = {
  id: string;
  title: string;
  subtitle: string | null;
  desktopImageUrl: string | null;
  mobileImageUrl?: string | null;
  actionUrl: string | null;
  order: number;
  updatedAt: number;
};

export type HomeChampionShowcaseSlide = {
  id: string;
  seasonLabel: string;
  title: string;
  subtitle: string | null;
  championTeamName: string;
  imageUrl: string | null;
  mobileImageUrl: string | null;
  ctaLabel: string | null;
  ctaHref: string | null;
  isActive: boolean;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
  hasImage: boolean;
  willAppearOnHomepage: boolean;
};
