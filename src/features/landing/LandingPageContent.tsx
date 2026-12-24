import { buildPublicSocialLinks, PublicFooter, PublicNav } from "@/features/landing/PublicChrome";
import { buildLandingReviews } from "@/features/landing/landingReviewUtils";
import { FinalCta, LandingHeroIntro } from "@/features/landing/LandingSections";
import { LandingActivityCards } from "@/features/landing/LandingActivityCards";
import { LandingPhotoStories } from "@/features/landing/LandingPhotoStories";
import { HallPortal } from "@/features/landing/HallPortal";
import { EditorialReviews } from "./EditorialReviews";
import { LandingChampions } from "./LandingChampions";
import { LandingHub } from "./LandingHub";
import { CommunityEditorial, CommunityMap, MerchandiseEditorial } from "./LandingReleaseA";
import "./landingReleaseA.css";
import "./landingEditorial.css";
import { buildDistributionPreview } from "@/features/landing/landingContentData";
import { buildLandingStructuredData } from "@/features/landing/landingPageSeo";
import { usePublicReveal } from "@/features/landing/usePublicReveal";
import type { PublicLandingProps } from "@/features/landing/landingTypes";
import {
  previewActivityCards,
  previewPhotoStories,
} from "@/features/landing/landingEditorialPreview";
import { publishedActivityArchive } from "@/features/landing/landingActivityArchive";

export function PublicLandingContent({
  publicDataError = false,
  dist,
  distError = false,
  activeSnapshot,
  settings,
  reviews,
  activityCards,
  photoStories,
  communityImage,
  featuredProduct,
  showcaseProducts,
}: PublicLandingProps = {}) {
  const motionRootRef = usePublicReveal();
  // Production public core does not yet provide these editorial collections.
  // Distinguish an unconfigured public projection from an indefinitely pending query.
  // Real, published props still take precedence whenever the data owner supplies them.
  const missingEditorialSources =
    import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT === "production" &&
    import.meta.env.VITE_PLP_BACKEND_SOURCE === "supabase_prod_core";
  const dataUnavailable = publicDataError || missingEditorialSources;
  const socialLinks = buildPublicSocialLinks(settings?.sosmedLinks ?? []);
  const mapPreview = buildDistributionPreview(activeSnapshot, dist);
  const reviewsLoading = reviews === undefined && !publicDataError;
  const reviewsError = reviews === undefined && publicDataError;
  const landingReviews = buildLandingReviews(reviews, reviewsLoading);
  // The map has its own live source; editorial gaps must not mark it unavailable.
  const mapPending =
    activeSnapshot === undefined || (activeSnapshot === null && dist === undefined);
  const mapFailed = distError || publicDataError;
  const mapLoading = mapPending && !mapFailed;
  const mapUnavailable = mapPending && mapFailed;
  const championsLoading = settings === undefined && reviews === undefined && !dataUnavailable;
  const championsUnavailable = settings === undefined && !championsLoading;
  const merchLoading =
    featuredProduct === undefined && showcaseProducts === undefined && !dataUnavailable;
  const merchUnavailable =
    dataUnavailable && showcaseProducts === undefined && featuredProduct === undefined;
  // shortcut: editorial records stay prop-driven until the migrated public CMS projection is verified; wire its route adapter after that contract is signed off.
  const activityPreview = activityCards === undefined && import.meta.env.DEV;
  const photoStoryPreview = photoStories === undefined && import.meta.env.DEV;
  const activityCollection =
    activityCards ??
    (activityPreview
      ? { status: "ready" as const, items: previewActivityCards }
      : { status: "ready" as const, items: publishedActivityArchive });
  const photoStoryCollection =
    photoStories ??
    (photoStoryPreview
      ? { status: "ready" as const, items: previewPhotoStories }
      : { status: "empty" as const });
  const jsonLd = buildLandingStructuredData(socialLinks);

  return (
    <main ref={motionRootRef} className="plp-public plp-home" data-landing-v3-structure="true">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <HallPortal navigation={<PublicNav showJoinCta={false} />} heroContent={<LandingHeroIntro />}>
        <CommunityEditorial image={communityImage} />
      </HallPortal>

      <LandingActivityCards collection={activityCollection}>
        {activityPreview ? (
          <p className="plp-editorial-preview-note">
            Pratinjau lokal. Konten kegiatan berasal dari contoh, bukan data terbit.
          </p>
        ) : null}
      </LandingActivityCards>

      <LandingPhotoStories collection={photoStoryCollection}>
        {photoStoryPreview ? (
          <p className="plp-photo-preview-note">
            Foto asli belum tersedia. Pratinjau ini memakai placeholder.
          </p>
        ) : null}
      </LandingPhotoStories>

      <CommunityMap
        preview={mapPreview}
        loading={mapLoading}
        unavailable={mapUnavailable}
        snapshot={activeSnapshot ?? undefined}
      />

      <LandingChampions
        slides={settings?.championShowcases ?? []}
        loading={championsLoading}
        unavailable={championsUnavailable}
      />
      <LandingHub />
      <MerchandiseEditorial
        products={showcaseProducts}
        featured={featuredProduct}
        loading={merchLoading}
        unavailable={merchUnavailable}
      />

      <section className="plp-release-a plp-a-reviews" id="reviews" aria-label="Ulasan member PLP">
        <EditorialReviews reviews={landingReviews} loading={reviewsLoading} error={reviewsError} />
      </section>

      <FinalCta />
      <PublicFooter socialLinks={socialLinks} landing />
    </main>
  );
}
