import type { LandingShowcaseProduct } from "@/lib/use-merch";
import type { SnapshotRow } from "@/lib/distribution-snapshots";
import type { LandingImageAsset } from "@/features/landing/landingAssetUtils";
import type { PublicUpcomingEventSlide } from "@/features/upcoming-events/UpcomingEventCarousel";
import type { PublicReview } from "@/features/landing/landingReviewUtils";
import type {
  LandingEditorialCollection,
  EditorialRecord,
  PhotoStory,
} from "@/features/landing/landingEditorialTypes";
import type { MerchProduct } from "@/data/merch";
import type { CityData } from "@/services/locationAggregator";

export type Distribution = {
  totalMembers: number;
  totalClaimed: number;
  totalCities: number;
  totalProvinces: number;
  /** Canonical census aggregates (memberDirectory.getLiveMemberDistribution). */
  verifiedMemberCount?: number;
  generatedAt?: number;
  cities?: CityData[];
};

export type DistributionPreview = {
  totalMembers: number | null;
  totalCities: number | null;
  totalProvinces: number | null;
  cities: CityData[];
};

export type CommunitySettings = {
  sosmedLinks: Array<{ platform: string; username: string; url: string }>;
  championShowcases?: import("@/lib/homepage-slides").ChampionShowcaseSlideResolved[];
};

export type Tournament = {
  id: string;
  title: string;
  status: string;
  champion: string | null;
  bracketStatus: string | null;
};

export type LandingStats = {
  signedInMembersCount: number;
  uniqueCitiesCount: number;
  activeRoomCount: number;
  activeRoomLabel: string | null;
  seasonCount: number;
  updatedAt?: number;
};

export interface PublicLandingProps {
  publicDataError?: boolean;
  activityCards?: LandingEditorialCollection<EditorialRecord>;
  photoStories?: LandingEditorialCollection<PhotoStory>;
  /** Admin Landing Assets → community_editorial_visual (absent = bundled archive photo). */
  communityImage?: import("./landingPublicApi").PublishedSlotImage;
  dist?: Distribution;
  /** The canonical live distribution read failed or is not configured. */
  distError?: boolean;
  activeSnapshot?: SnapshotRow | null;
  settings?: CommunitySettings | null;
  tournaments?: Tournament[];
  reviews?: PublicReview[];
  assets?: LandingImageAsset[];
  upcomingEventSlides?: PublicUpcomingEventSlide[];
  stats?: LandingStats;
  featuredProduct?: MerchProduct | null;
  showcaseProducts?: LandingShowcaseProduct[] | null;
  showcaseSettings?: { autoplayEnabled: boolean; autoplayIntervalMs: number };
}
