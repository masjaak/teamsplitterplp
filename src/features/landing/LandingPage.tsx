import { useEffect, useMemo } from "react";
import { useMutation, useQuery } from "convex/react";
import { useQuery as useReactQuery, useQueryClient } from "@tanstack/react-query";
import {
  listSupabaseDevPublicReviews,
  useSupabaseDevPublicReviews,
} from "@/lib/plp-supabase-public-reviews";
import { anyApi } from "convex/server";
import { api } from "../../../convex/_generated/api";
import {
  getSupabaseDevPublicLandingStats,
  subscribeToSupabaseDevPublicLandingStats,
  SUPABASE_DEV_PUBLIC_LANDING_STATS_QUERY_KEY,
  useSupabaseDevPublicLandingStats,
} from "@/lib/plp-supabase-public-landing-stats";
import {
  getSupabaseDevPublicLandingAssets,
  isSupabaseDevPublicLandingAssetsEnabled,
  subscribeToSupabaseDevPublicLandingAssets,
  SUPABASE_DEV_PUBLIC_LANDING_ASSETS_QUERY_KEY,
} from "@/lib/plp-supabase-public-landing-assets";
import {
  listSupabaseDevPublicTournamentCards,
  useSupabaseDevPublicTournamentCards,
  type PublicTournamentCard,
} from "@/lib/plp-supabase-public-tournament-cards";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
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

export function PublicLanding() {
  const queryClient = useQueryClient();
  const landingStatsStagingEnv = useMemo(
    () => ({
      VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT as
        string | undefined,
      VITE_PLP_BACKEND_SOURCE: import.meta.env.VITE_PLP_BACKEND_SOURCE as string | undefined,
      VITE_PLP_SUPABASE_LANDING_STATS: import.meta.env.VITE_PLP_SUPABASE_LANDING_STATS as
        string | undefined,
      VITE_PLP_SUPABASE_LANDING_ASSETS: import.meta.env.VITE_PLP_SUPABASE_LANDING_ASSETS as
        string | undefined,
      VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
      VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as
        string | undefined,
    }),
    [],
  );
  const landingStatsFromSupabase = useSupabaseDevPublicLandingStats(landingStatsStagingEnv);
  const landingAssetsFromSupabase = isSupabaseDevPublicLandingAssetsEnabled(landingStatsStagingEnv);
  const tournamentsFromSupabase = useSupabaseDevPublicTournamentCards(landingStatsStagingEnv);
  const reviewsFromSupabase = useSupabaseDevPublicReviews(landingStatsStagingEnv);
  const { data: supabaseLandingStats } = useReactQuery({
    queryKey: SUPABASE_DEV_PUBLIC_LANDING_STATS_QUERY_KEY,
    queryFn: () => getSupabaseDevPublicLandingStats(landingStatsStagingEnv),
    enabled: landingStatsFromSupabase,
    staleTime: 60_000,
    retry: 1,
  });
  const { data: supabaseLandingAssets } = useReactQuery({
    queryKey: SUPABASE_DEV_PUBLIC_LANDING_ASSETS_QUERY_KEY,
    queryFn: () => getSupabaseDevPublicLandingAssets(landingStatsStagingEnv),
    enabled: landingAssetsFromSupabase,
    staleTime: 60_000,
    retry: false,
  });
  const { data: supabaseReviews } = useReactQuery({
    queryKey: ["plp", "supabase-dev", "public-reviews"],
    queryFn: () => listSupabaseDevPublicReviews(landingStatsStagingEnv),
    enabled: reviewsFromSupabase,
    staleTime: 60_000,
    retry: 1,
  });
  const { data: supabaseTournaments } = useReactQuery({
    // The imported card projection has no Realtime publication; it is a staging snapshot.
    queryKey: ["plp", "staging", "supabase-dev", "publicTournamentList"],
    queryFn: () => listSupabaseDevPublicTournamentCards(landingStatsStagingEnv),
    enabled: tournamentsFromSupabase,
    retry: false,
    staleTime: 30_000,
  });
  const landingStatsFallback = (
    <PublicLandingContent
      stats={landingStatsFromSupabase ? supabaseLandingStats : undefined}
      reviews={reviewsFromSupabase ? supabaseReviews : undefined}
      tournaments={tournamentsFromSupabase ? supabaseTournaments : undefined}
      assets={landingAssetsFromSupabase ? supabaseLandingAssets?.assets : undefined}
      upcomingEventSlides={
        landingAssetsFromSupabase ? supabaseLandingAssets?.upcomingEventSlides : undefined
      }
    />
  );

  useEffect(() => {
    if (!landingStatsFromSupabase) return;
    return subscribeToSupabaseDevPublicLandingStats(landingStatsStagingEnv, () => {
      void queryClient.invalidateQueries({ queryKey: SUPABASE_DEV_PUBLIC_LANDING_STATS_QUERY_KEY });
    });
  }, [landingStatsFromSupabase, landingStatsStagingEnv, queryClient]);

  useEffect(() => {
    if (!landingAssetsFromSupabase) return;
    return subscribeToSupabaseDevPublicLandingAssets(landingStatsStagingEnv, () => {
      void queryClient.invalidateQueries({
        queryKey: SUPABASE_DEV_PUBLIC_LANDING_ASSETS_QUERY_KEY,
      });
    });
  }, [landingAssetsFromSupabase, landingStatsStagingEnv, queryClient]);

  if (landingStatsFromSupabase) return landingStatsFallback;

  return (
    <RouteErrorBoundary fallback={landingStatsFallback}>
      <PublicLandingWithQueries
        landingStatsFromSupabase={landingStatsFromSupabase}
        supabaseLandingStats={supabaseLandingStats}
        reviewsFromSupabase={reviewsFromSupabase}
        supabaseReviews={supabaseReviews}
        tournamentsFromSupabase={tournamentsFromSupabase}
        supabaseTournaments={supabaseTournaments}
        landingAssetsFromSupabase={landingAssetsFromSupabase}
        supabaseLandingAssets={supabaseLandingAssets}
      />
    </RouteErrorBoundary>
  );
}

function PublicLandingWithQueries({
  landingStatsFromSupabase,
  supabaseLandingStats,
  reviewsFromSupabase,
  supabaseReviews,
  tournamentsFromSupabase,
  supabaseTournaments,
  landingAssetsFromSupabase,
  supabaseLandingAssets,
}: {
  landingStatsFromSupabase: boolean;
  supabaseLandingStats: LandingStats | undefined;
  reviewsFromSupabase: boolean;
  supabaseReviews: PublicReview[] | undefined;
  tournamentsFromSupabase: boolean;
  supabaseTournaments: PublicTournamentCard[] | undefined;
  landingAssetsFromSupabase: boolean;
  supabaseLandingAssets: Awaited<ReturnType<typeof getSupabaseDevPublicLandingAssets>> | undefined;
}) {
  const settings = useQuery(anyApi.community.getCommunitySettings, {}) as
    CommunitySettings | null | undefined;
  const activeSnapshot = useQuery(anyApi.distributionSnapshots.getActive, {}) as
    SnapshotRow | null | undefined;
  const dist = useQuery(
    anyApi.memberDirectory.getMemberDistributionFromDatabase,
    landingDistributionArgs(activeSnapshot),
  ) as Distribution | undefined;
  const convexTournaments = useQuery(
    anyApi.publicContent.publicTournamentList,
    tournamentsFromSupabase ? "skip" : {},
  ) as Tournament[] | undefined;
  const tournaments = tournamentsFromSupabase ? supabaseTournaments : convexTournaments;
  // Staging-only Supabase adapters cover public reviews and landing aggregates;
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
    if (typeof window === "undefined") return;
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
  }, [recordEvent]);

  return (
    <PublicLandingContent
      dist={dist}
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
