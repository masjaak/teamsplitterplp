import { useEffect, useState } from "react";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { PublicLandingContent } from "@/features/landing/LandingPageContent";
import type { LandingImageAsset } from "@/features/landing/landingAssetUtils";
import type { LandingStats, Tournament } from "@/features/landing/landingTypes";
import type { PublicReview } from "@/features/landing/landingReviewUtils";

/**
 * Live production landing is explicitly Convex-free.
 * Only the seven independently verified, intentionally public landing image
 * derivatives are readable through the allowlisted R2 Worker. Other R2 files
 * remain private and cannot be guessed/downloaded through this worker.
 */
const PUBLIC_MEDIA = "https://plp-public-landing-assets.palevvi-bfg.workers.dev";
const assetNames = [
  ["hero_visual", "Hero PLP"],
  ["community_visual", "Komunitas PLP"],
  ["tournament_visual", "Turnamen PLP"],
  ["mabar_moment_visual", "Momen mabar PLP"],
  ["app_preview_visual", "PLP Apps"],
  ["upcoming_event_charity_match", "Charity Match PLP"],
  ["upcoming_event_perang_bintang", "Perang Bintang PLP"],
] as const;

export const PUBLIC_LANDING_ASSETS: LandingImageAsset[] = assetNames.map(([slotKey, label]) => ({
  slotKey,
  label,
  altText: label,
  caption: null,
  imageUrl: PUBLIC_MEDIA + "/" + slotKey + ".webp",
  images: [{
    imageUrl: PUBLIC_MEDIA + "/" + slotKey + ".webp",
    altText: label,
    caption: null,
    sortOrder: 1,
    isActive: true,
  }],
}));

type PublicLandingSnapshot = LandingStats & {
  tournaments?: Tournament[];
  reviews?: PublicReview[];
  sourceSnapshotDate?: string;
};

const PROD_SUPABASE = "https://suvtgnqkjbafvaqcnpes.supabase.co";
const DEV_SUPABASE = "https://rlbyswuwtbhssbicgeao.supabase.co";

export function landingPublicApiConfig(env: {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_PLP_RUNTIME_ENVIRONMENT?: string;
}) {
  const target = env.VITE_PLP_RUNTIME_ENVIRONMENT === "production" ? PROD_SUPABASE :
    env.VITE_PLP_RUNTIME_ENVIRONMENT === "staging" ? DEV_SUPABASE : null;
  if (!target || env.VITE_SUPABASE_URL?.replace(/\/$/, "") !== target) return null;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!key || !/^(?:sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)$/.test(key)) return null;
  return { url: target + "/rest/v1/rpc/plp_public_landing_summary_v1", key };
}

export function PublicLanding() {
  const [snapshot, setSnapshot] = useState<PublicLandingSnapshot | null>(null);
  useEffect(() => {
    const config = landingPublicApiConfig(import.meta.env as unknown as Parameters<typeof landingPublicApiConfig>[0]);
    if (!config) return;
    const controller = new AbortController();
    void fetch(config.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: config.key,
      },
      body: "{}",
      signal: controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error("Public landing data unavailable");
      const value: unknown = await response.json();
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new Error("Invalid public landing payload");
      }
      const result = value as Record<string, unknown>;
      for (const field of ["signedInMembersCount", "uniqueCitiesCount", "activeRoomCount", "seasonCount"]) {
        if (typeof result[field] !== "number" || !Number.isFinite(result[field])) {
          throw new Error("Invalid public landing aggregates");
        }
      }
      setSnapshot(result as PublicLandingSnapshot);
    }).catch(() => {
      // Public fallback remains available when the public stats endpoint is
      // unreachable. Never fall back to disabled Convex or private member data.
    });
    return () => controller.abort();
  }, []);

  return (
    <RouteErrorBoundary fallback={<PublicLandingContent assets={PUBLIC_LANDING_ASSETS} />}>
      <PublicLandingContent
        assets={PUBLIC_LANDING_ASSETS}
        activeSnapshot={null}
        stats={snapshot ?? undefined}
        tournaments={snapshot?.tournaments ?? []}
        reviews={snapshot?.reviews ?? []}
        upcomingEventSlides={[]}
      />
    </RouteErrorBoundary>
  );
}
