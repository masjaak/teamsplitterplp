import { useEffect, useMemo } from "react";
import { useQuery as useReactQuery, useQueryClient } from "@tanstack/react-query";
import { getFeaturedProduct } from "@/data/merch";
import {
  listSupabaseDevPublicReviews,
  subscribeToSupabaseDevPublicReviews,
  SUPABASE_DEV_PUBLIC_REVIEWS_QUERY_KEY,
  isSupabaseDevPublicReviewsReadEnabled,
} from "@/lib/plp-supabase-public-reviews";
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
} from "@/lib/plp-supabase-public-tournament-cards";
import { isSupabaseDevAnalyticsEnabled } from "@/lib/plp-supabase-analytics-events";
import {
  getSupabaseDevPublicMerchCatalog,
  isSupabaseDevPublicMerchEnabled,
  subscribeToSupabaseDevPublicMerch,
  SUPABASE_DEV_PUBLIC_MERCH_QUERY_KEY,
} from "@/lib/plp-supabase-public-merch";
import { useSupabaseAnalyticsEvent } from "@/features/landing/useSupabaseAnalyticsEvent";
import { buildLiveDistributionPreview } from "@/features/landing/landingContentData";
import { PublicLandingWithQueries } from "@/features/landing/PublicLandingWithQueries";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { PublicLandingContent } from "@/features/landing/LandingPageContent";
import {
  fetchSupabaseDevPublicDistributionMap,
  isSupabaseDevPublicDistributionMapEnabled,
  subscribeToSupabaseDevPublicDistributionMap,
  SUPABASE_DEV_PUBLIC_DISTRIBUTION_MAP_QUERY_KEY,
} from "@/lib/plp-supabase-public-distribution";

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
      VITE_PLP_SUPABASE_ANALYTICS_EVENTS: import.meta.env.VITE_PLP_SUPABASE_ANALYTICS_EVENTS as
        string | undefined,
      VITE_PLP_SUPABASE_PUBLIC_MERCH: import.meta.env.VITE_PLP_SUPABASE_PUBLIC_MERCH as
        string | undefined,
      VITE_PLP_SUPABASE_PUBLIC_DISTRIBUTION_MAP: import.meta.env
        .VITE_PLP_SUPABASE_PUBLIC_DISTRIBUTION_MAP as string | undefined,
      VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
      VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as
        string | undefined,
    }),
    [],
  );
  const landingStatsFromSupabase = useSupabaseDevPublicLandingStats(landingStatsStagingEnv);
  const landingAssetsFromSupabase = isSupabaseDevPublicLandingAssetsEnabled(landingStatsStagingEnv);
  const analyticsFromSupabase = isSupabaseDevAnalyticsEnabled(landingStatsStagingEnv);
  const merchFromSupabase = isSupabaseDevPublicMerchEnabled(landingStatsStagingEnv);
  const distributionFromSupabase =
    isSupabaseDevPublicDistributionMapEnabled(landingStatsStagingEnv);
  useSupabaseAnalyticsEvent(analyticsFromSupabase, landingStatsStagingEnv, "landing_view");
  const tournamentsFromSupabase = useSupabaseDevPublicTournamentCards(landingStatsStagingEnv);
  const reviewsFromSupabase = isSupabaseDevPublicReviewsReadEnabled(landingStatsStagingEnv);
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
    queryKey: SUPABASE_DEV_PUBLIC_REVIEWS_QUERY_KEY,
    queryFn: () => listSupabaseDevPublicReviews(landingStatsStagingEnv),
    enabled: reviewsFromSupabase,
    staleTime: 60_000,
    retry: 1,
  });
  const { data: supabaseMerch } = useReactQuery({
    queryKey: SUPABASE_DEV_PUBLIC_MERCH_QUERY_KEY,
    queryFn: () => getSupabaseDevPublicMerchCatalog(landingStatsStagingEnv),
    enabled: merchFromSupabase,
    staleTime: 30_000,
    retry: false,
  });
  const { data: supabaseTournaments } = useReactQuery({
    // The imported card projection has no Realtime publication; it is a staging snapshot.
    queryKey: ["plp", "staging", "supabase-dev", "publicTournamentList"],
    queryFn: () => listSupabaseDevPublicTournamentCards(landingStatsStagingEnv),
    enabled: tournamentsFromSupabase,
    retry: false,
    staleTime: 30_000,
  });
  const { data: supabasePublicDistribution, isError: supabasePublicDistributionError } =
    useReactQuery({
      queryKey: SUPABASE_DEV_PUBLIC_DISTRIBUTION_MAP_QUERY_KEY,
      queryFn: () => fetchSupabaseDevPublicDistributionMap(landingStatsStagingEnv),
      enabled: distributionFromSupabase,
      retry: false,
      staleTime: 30_000,
    });
  const distributionPreview = useMemo(() => {
    if (!distributionFromSupabase) return undefined;
    if (supabasePublicDistribution) {
      return buildLiveDistributionPreview(supabasePublicDistribution.live);
    }
    return supabasePublicDistributionError ? null : undefined;
  }, [distributionFromSupabase, supabasePublicDistribution, supabasePublicDistributionError]);
  const landingStatsFallback = (
    <PublicLandingContent
      stats={landingStatsFromSupabase ? supabaseLandingStats : undefined}
      distributionPreview={distributionPreview}
      reviews={reviewsFromSupabase ? supabaseReviews : undefined}
      tournaments={tournamentsFromSupabase ? supabaseTournaments : undefined}
      assets={landingAssetsFromSupabase ? supabaseLandingAssets?.assets : undefined}
      upcomingEventSlides={
        landingAssetsFromSupabase ? supabaseLandingAssets?.upcomingEventSlides : undefined
      }
      featuredProduct={
        merchFromSupabase && supabaseMerch?.sourceMode === "managed"
          ? supabaseMerch.featuredProduct
          : merchFromSupabase
            ? getFeaturedProduct()
            : undefined
      }
      showcaseProducts={
        merchFromSupabase ? (supabaseMerch?.landingShowcase ?? undefined) : undefined
      }
      showcaseSettings={
        merchFromSupabase && supabaseMerch
          ? {
              autoplayEnabled: supabaseMerch.settings.landingAutoplayEnabled,
              autoplayIntervalMs: supabaseMerch.settings.landingAutoplayIntervalMs,
            }
          : undefined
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

  useEffect(() => {
    if (!reviewsFromSupabase) return;
    return subscribeToSupabaseDevPublicReviews(landingStatsStagingEnv, () => {
      void queryClient.invalidateQueries({ queryKey: SUPABASE_DEV_PUBLIC_REVIEWS_QUERY_KEY });
    });
  }, [landingStatsStagingEnv, queryClient, reviewsFromSupabase]);

  useEffect(() => {
    if (!merchFromSupabase) return;
    return subscribeToSupabaseDevPublicMerch(landingStatsStagingEnv, () => {
      void queryClient.invalidateQueries({ queryKey: SUPABASE_DEV_PUBLIC_MERCH_QUERY_KEY });
    });
  }, [landingStatsStagingEnv, merchFromSupabase, queryClient]);

  useEffect(() => {
    if (!distributionFromSupabase) return;
    return subscribeToSupabaseDevPublicDistributionMap(landingStatsStagingEnv, () => {
      void queryClient.invalidateQueries({
        queryKey: SUPABASE_DEV_PUBLIC_DISTRIBUTION_MAP_QUERY_KEY,
      });
    });
  }, [distributionFromSupabase, landingStatsStagingEnv, queryClient]);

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
        analyticsFromSupabase={analyticsFromSupabase}
        distributionFromSupabase={distributionFromSupabase}
        distributionPreview={distributionPreview}
      />
    </RouteErrorBoundary>
  );
}
