import { useEffect } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { PublicLandingContent } from "@/features/landing/LandingPageContent";
import type {
  CommunitySettings,
  Distribution,
  LandingStats,
  Tournament,
} from "@/features/landing/landingTypes";
import { useFeaturedMerchProduct, useLandingShowcase } from "@/lib/use-merch";
import type { SnapshotRow } from "@/lib/distribution-snapshots";
import {
  buildAnalyticsEventId,
  claimAnalyticsEvent,
  getAnalyticsSessionId,
} from "@/lib/analytics-dedupe";
import { landingDistributionArgs } from "@/lib/phase4a-query-activation";
import type { PublicReview } from "@/features/landing/landingReviewUtils";
import type { SupabaseDevPublicLandingAssets } from "@/lib/plp-supabase-public-landing-assets";
import type { PublicTournamentCard } from "@/lib/plp-supabase-public-tournament-cards";
import type { DistributionPreview } from "@/features/landing/landingTypes";

export function PublicLandingWithQueries({
  landingStatsFromSupabase,
  supabaseLandingStats,
  reviewsFromSupabase,
  supabaseReviews,
  tournamentsFromSupabase,
  supabaseTournaments,
  landingAssetsFromSupabase,
  supabaseLandingAssets,
  analyticsFromSupabase,
  distributionFromSupabase,
  distributionPreview,
}: {
  landingStatsFromSupabase: boolean;
  supabaseLandingStats: LandingStats | undefined;
  reviewsFromSupabase: boolean;
  supabaseReviews: PublicReview[] | undefined;
  tournamentsFromSupabase: boolean;
  supabaseTournaments: PublicTournamentCard[] | undefined;
  landingAssetsFromSupabase: boolean;
  supabaseLandingAssets: SupabaseDevPublicLandingAssets | undefined;
  analyticsFromSupabase: boolean;
  distributionFromSupabase: boolean;
  distributionPreview: DistributionPreview | null | undefined;
}) {
  const settings = useQuery(anyApi.community.getCommunitySettings, {}) as
    CommunitySettings | null | undefined;
  const activeSnapshot = useQuery(
    anyApi.distributionSnapshots.getActive,
    distributionFromSupabase ? "skip" : {},
  ) as SnapshotRow | null | undefined;
  const dist = useQuery(
    anyApi.memberDirectory.getMemberDistributionFromDatabase,
    distributionFromSupabase ? "skip" : landingDistributionArgs(activeSnapshot),
  ) as Distribution | undefined;
  const convexTournaments = useQuery(
    anyApi.publicContent.publicTournamentList,
    tournamentsFromSupabase ? "skip" : {},
  ) as Tournament[] | undefined;
  const tournaments = tournamentsFromSupabase ? supabaseTournaments : convexTournaments;
  // Staging-only Supabase adapters cover public reviews, merch, and landing aggregates;
  // remaining landing reads stay on isolated Convex staging until verified.
  const convexReviews = useQuery(
    anyApi.publicReviews.listApproved,
    reviewsFromSupabase ? "skip" : {},
  ) as PublicReview[] | undefined;
  const reviews = reviewsFromSupabase ? supabaseReviews : convexReviews;
  const convexAssets = useQuery(
    api.landingAssets.listPublic,
    landingAssetsFromSupabase ? "skip" : {},
  );
  const assets = landingAssetsFromSupabase ? supabaseLandingAssets?.assets : convexAssets;
  const convexUpcomingEventSlides = useQuery(
    api.landingAssets.listUpcomingEventPublic,
    landingAssetsFromSupabase ? "skip" : {},
  );
  const upcomingEventSlides = landingAssetsFromSupabase
    ? supabaseLandingAssets?.upcomingEventSlides
    : convexUpcomingEventSlides;
  const convexStats = useQuery(
    anyApi.landingStats.getLandingStats,
    landingStatsFromSupabase ? "skip" : {},
  ) as LandingStats | undefined;
  const stats = landingStatsFromSupabase ? supabaseLandingStats : convexStats;
  const featuredProduct = useFeaturedMerchProduct();
  const { products: showcaseProducts, settings: showcaseSettingsRaw } = useLandingShowcase();
  const showcaseSettings = showcaseSettingsRaw
    ? {
        autoplayEnabled: showcaseSettingsRaw.landingAutoplayEnabled,
        autoplayIntervalMs: showcaseSettingsRaw.landingAutoplayIntervalMs,
      }
    : undefined;
  const recordEvent = useMutation(anyApi.analytics.recordEvent);

  useEffect(() => {
    if (analyticsFromSupabase || typeof window === "undefined") return;
    const sessionId = getAnalyticsSessionId(window.sessionStorage);
    const eventId = buildAnalyticsEventId({
      eventType: "landing_view",
      path: window.location.pathname,
      sessionId,
    });
    if (!claimAnalyticsEvent(window.sessionStorage, eventId)) return;
    void recordEvent({
      eventType: "landing_view",
      path: window.location.pathname,
      referrer: document.referrer || undefined,
      anonymousSessionId: sessionId,
      eventId,
    }).catch(() => {});
  }, [analyticsFromSupabase, recordEvent]);

  return (
    <PublicLandingContent
      dist={dist}
      distributionPreview={distributionPreview}
      activeSnapshot={activeSnapshot}
      settings={settings}
      tournaments={tournaments}
      reviews={reviews}
      assets={assets}
      upcomingEventSlides={upcomingEventSlides}
      stats={stats}
      featuredProduct={featuredProduct}
      showcaseProducts={showcaseProducts ?? null}
      showcaseSettings={showcaseSettings}
    />
  );
}
