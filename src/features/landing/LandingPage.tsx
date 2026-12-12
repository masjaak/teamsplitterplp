import { useEffect, useState } from "react";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { PublicLandingContent } from "@/features/landing/LandingPageContent";
import type { LandingImageAsset } from "@/features/landing/landingAssetUtils";
import type {
  Distribution,
  LandingStats,
  Tournament,
  PublicLandingProps,
} from "@/features/landing/landingTypes";
import type { PublicReview } from "@/features/landing/landingReviewUtils";
import { publicLandingAssetUrl } from "./publicLandingMedia";
import {
  landingDistributionConfig,
  landingPublicApiConfig,
  landingRuntimeQueryConfig,
  loadRuntimeLandingSummary,
  parseLiveDistribution,
  parsePublishedChampionShowcases,
  parsePublishedLandingSlots,
  parsePublishedMerchShowcase,
} from "@/features/landing/landingPublicApi";

/**
 * Live production landing is explicitly Convex-free.
 * Only the seven independently verified, intentionally public landing image
 * derivatives are readable through the allowlisted R2 Worker. Other R2 files
 * remain private and cannot be guessed/downloaded through this worker.
 */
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
  imageUrl: publicLandingAssetUrl(slotKey, import.meta.env.VITE_ROUTE_SMOKE_MODE),
  images: [
    {
      imageUrl: publicLandingAssetUrl(slotKey, import.meta.env.VITE_ROUTE_SMOKE_MODE),
      altText: label,
      caption: null,
      sortOrder: 1,
      isActive: true,
    },
  ],
}));

type PublicLandingSnapshot = LandingStats & {
  tournaments?: Tournament[];
  reviews?: PublicReview[];
  sourceSnapshotDate?: string;
  photoStories?: PublicLandingProps["photoStories"];
  championShowcases?: NonNullable<PublicLandingProps["settings"]>["championShowcases"];
};

/** Anonymous plp-runtime query; returns the parsed value only when it is non-empty, unless keepEmpty. */
function usePublishedRuntimeQuery<T extends object>(
  path: string,
  parse: (body: unknown) => T,
  keepEmpty = false,
) {
  const [value, setValue] = useState<T>();
  useEffect(() => {
    const config = landingRuntimeQueryConfig(
      {
        VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
        VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT,
        VITE_PLP_RUNTIME_URL: import.meta.env.VITE_PLP_RUNTIME_URL,
      },
      path,
    );
    if (!config) return;
    const controller = new AbortController();
    void fetch(config.url, {
      method: "POST",
      headers: { "content-type": "application/json", ...(config.key ? { apikey: config.key } : {}) },
      body: config.body,
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) return;
        // The parsers read the whole { status, value } envelope themselves.
        const body = await response.json();
        const parsed = parse(body);
        // An empty result counts only from a successful read; parsers also return empty on errors.
        if (Object.keys(parsed).length > 0 || (keepEmpty && body?.status === "success")) {
          setValue(parsed);
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [path, parse]);
  return value;
}

export function PublicLanding() {
  const [snapshot, setSnapshot] = useState<PublicLandingSnapshot | null>(null);
  const [publicDataError, setPublicDataError] = useState(false);
  const [dist, setDist] = useState<Distribution | undefined>(undefined);
  const [distError, setDistError] = useState(false);
  useEffect(() => {
    const config = landingDistributionConfig({
      VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
      VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT,
      VITE_PLP_RUNTIME_URL: import.meta.env.VITE_PLP_RUNTIME_URL,
    });
    if (!config) {
      setDistError(true);
      return;
    }
    const controller = new AbortController();
    void fetch(config.url, {
      method: "POST",
      headers: { "content-type": "application/json", ...(config.key ? { apikey: config.key } : {}) },
      body: config.body,
      signal: controller.signal,
    })
      .then(async (response) => {
        const parsed = response.ok ? parseLiveDistribution(await response.json()) : null;
        if (!parsed) throw new Error("Live distribution unavailable");
        setDist(parsed);
        setDistError(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setDistError(true);
      });
    return () => controller.abort();
  }, []);
  // Admin publications after the cutoff. Failure or none keeps the bundled/verified artwork.
  const publishedChampions = usePublishedRuntimeQuery(
    "community:getCommunitySettings",
    parsePublishedChampionShowcases,
  );
  const slots = usePublishedRuntimeQuery("landingAssets:listPublic", parsePublishedLandingSlots);
  const showcaseProducts = usePublishedRuntimeQuery(
    "merch:getLandingShowcase",
    parsePublishedMerchShowcase,
    true, // [] is the designed empty catalog; undefined would keep "Memuat katalog merch…".
  );
  const communityImage = slots?.community_editorial_visual?.[0];
  const photoStoryImages = slots?.photo_story_visual;
  const publishedPhotoStories: PublicLandingProps["photoStories"] = photoStoryImages
    ? {
        status: "ready",
        items: photoStoryImages.map((image, index) => ({
          id: `photo_story_visual-${index}`,
          imageUrl: image.imageUrl,
          label: image.caption ?? image.altText,
          altText: image.altText,
          description: "",
        })),
      }
    : undefined;
  const championShowcases =
    snapshot?.championShowcases || publishedChampions
      ? [...(snapshot?.championShowcases ?? []), ...(publishedChampions ?? [])]
      : undefined;
  useEffect(() => {
    const config = landingPublicApiConfig({
      VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
      VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT,
    });
    const runtimeUrl = import.meta.env.VITE_PLP_RUNTIME_URL as string | undefined;
    if (!config && !runtimeUrl) {
      if (import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT === "production") {
        setPublicDataError(true);
      }
      return;
    }
    const controller = new AbortController();
    const load = runtimeUrl
      ? loadRuntimeLandingSummary(runtimeUrl, controller.signal)
      : fetch(config!.url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            apikey: config!.key,
          },
          body: "{}",
          signal: controller.signal,
        }).then((response) => {
          if (!response.ok) throw new Error("Public landing data unavailable");
          return response.json() as Promise<unknown>;
        });
    void load
      .then((value) => {
        if (!value || typeof value !== "object" || Array.isArray(value)) {
          throw new Error("Invalid public landing payload");
        }
        const result = value as Record<string, unknown>;
        for (const field of [
          "signedInMembersCount",
          "uniqueCitiesCount",
          "activeRoomCount",
          "seasonCount",
        ]) {
          if (typeof result[field] !== "number" || !Number.isFinite(result[field])) {
            throw new Error("Invalid public landing aggregates");
          }
        }
        setSnapshot(result as PublicLandingSnapshot);
        setPublicDataError(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setPublicDataError(true);
        // Public fallback remains available when the public stats endpoint is
        // unreachable. Never fall back to disabled Convex or private member data.
      });
    return () => controller.abort();
  }, []);

  return (
    <RouteErrorBoundary
      fallback={<PublicLandingContent publicDataError assets={PUBLIC_LANDING_ASSETS} />}
    >
      <PublicLandingContent
        publicDataError={publicDataError}
        assets={PUBLIC_LANDING_ASSETS}
        activeSnapshot={null}
        dist={dist}
        distError={distError}
        stats={snapshot ?? undefined}
        tournaments={snapshot?.tournaments ?? []}
        reviews={snapshot ? (snapshot.reviews ?? []) : undefined}
        photoStories={snapshot?.photoStories ?? publishedPhotoStories}
        communityImage={communityImage}
        showcaseProducts={showcaseProducts}
        settings={championShowcases ? { sosmedLinks: [], championShowcases } : undefined}
        upcomingEventSlides={[]}
      />
    </RouteErrorBoundary>
  );
}
