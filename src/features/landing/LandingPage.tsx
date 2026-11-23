import { useEffect } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { PublicLandingContent } from "@/features/landing/LandingPageContent";
import type { CommunitySettings, Distribution } from "@/features/landing/landingTypes";
import { useFeaturedMerchProduct, useLandingShowcase } from "@/lib/use-merch";
import type { SnapshotRow } from "@/lib/distribution-snapshots";
import {
  buildAnalyticsEventId,
  claimAnalyticsEvent,
  getAnalyticsSessionId,
} from "@/lib/analytics-dedupe";
import { landingDistributionArgs } from "@/lib/phase4a-query-activation";
import type { PublicReview } from "@/features/landing/landingReviewUtils";
import { useSlowLoading } from "@/lib/use-slow-loading";
import {
  landingDataAvailability,
  landingDataPending,
} from "@/features/landing/landingDataAvailability";

export function PublicLanding() {
  return (
    <RouteErrorBoundary fallback={<PublicLandingContent publicDataError />}>
      <PublicLandingWithQueries />
    </RouteErrorBoundary>
  );
}

function PublicLandingWithQueries() {
  const settings = useQuery(anyApi.community.getCommunitySettings, {}) as
    CommunitySettings | null | undefined;
  const activeSnapshot = useQuery(anyApi.distributionSnapshots.getActive, {}) as
    SnapshotRow | null | undefined;
  const dist = useQuery(
    anyApi.memberDirectory.getMemberDistributionFromDatabase,
    landingDistributionArgs(activeSnapshot),
  ) as Distribution | undefined;
  const reviews = useQuery(anyApi.publicReviews.listApproved, {}) as PublicReview[] | undefined;
  const featuredProduct = useFeaturedMerchProduct();
  const { products: showcaseProducts } = useLandingShowcase();
  const publicDataPending = landingDataPending([
    settings,
    activeSnapshot,
    dist,
    reviews,
    featuredProduct,
    showcaseProducts,
  ]);
  const slowPublicData = useSlowLoading(publicDataPending, 8000);
  const publicDataError =
    landingDataAvailability(publicDataPending, slowPublicData) === "unavailable";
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
      reviews={reviews}
      featuredProduct={featuredProduct}
      showcaseProducts={showcaseProducts}
      publicDataError={publicDataError}
    />
  );
}
