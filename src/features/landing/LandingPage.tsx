import { useEffect } from "react";
import { useMutation, useQuery } from "convex/react";
import { useQuery as useReactQuery } from "@tanstack/react-query";
import {
  listSupabaseDevPublicReviews,
  useSupabaseDevPublicReviews,
} from "@/lib/plp-supabase-public-reviews";
import { anyApi } from "convex/server";
import { api } from "../../../convex/_generated/api";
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
  return (
    <RouteErrorBoundary fallback={<PublicLandingContent />}>
      <PublicLandingWithQueries />
    </RouteErrorBoundary>
  );
}

function PublicLandingWithQueries() {
  const settings = useQuery(anyApi.community.getCommunitySettings, {}) as
    | CommunitySettings
    | null
    | undefined;
  const activeSnapshot = useQuery(anyApi.distributionSnapshots.getActive, {}) as
    | SnapshotRow
    | null
    | undefined;
  const dist = useQuery(
    anyApi.memberDirectory.getMemberDistributionFromDatabase,
    landingDistributionArgs(activeSnapshot),
  ) as Distribution | undefined;
  const tournaments = useQuery(anyApi.publicContent.publicTournamentList, {}) as
    | Tournament[]
    | undefined;
  // Staging-only Supabase public reviews; all other landing reads remain on
  // isolated Convex staging until their replacement contracts are verified.
  const reviewsStagingEnv = {
    VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT as string | undefined,
    VITE_PLP_BACKEND_SOURCE: import.meta.env.VITE_PLP_BACKEND_SOURCE as string | undefined,
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
    VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined,
  };
  const reviewsFromSupabase = useSupabaseDevPublicReviews(reviewsStagingEnv);
  const convexReviews = useQuery(
    anyApi.publicReviews.listApproved,
    reviewsFromSupabase ? "skip" : {},
  ) as PublicReview[] | undefined;
  const { data: supabaseReviews } = useReactQuery({
    queryKey: ["plp", "supabase-dev", "public-reviews"],
    queryFn: () => listSupabaseDevPublicReviews(reviewsStagingEnv),
    enabled: reviewsFromSupabase,
    staleTime: 60_000,
    retry: 1,
  });
  const reviews = reviewsFromSupabase ? supabaseReviews : convexReviews;
  const assets = useQuery(api.landingAssets.listPublic, {});
  const upcomingEventSlides = useQuery(api.landingAssets.listUpcomingEventPublic, {});
  const stats = useQuery(anyApi.landingStats.getLandingStats, {}) as LandingStats | undefined;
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
