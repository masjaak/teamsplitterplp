// Landing media sync scenes with synthetic fixtures (harness only, not live data).
// /admin-landing-assets: Admin → Landing Assets (no-consumer worker slots hidden, two new slots).
// /landing-media: "Kenal PLP" image, photo stories, merch; ?published=1 shows admin publications,
// without it the bundled archive photo and the empty gallery (today's production state).
import "@/features/landing/landingReleaseA.css";
import "@/features/landing/landingEditorial.css";
import { fixtures } from "../fixtures/convex-react";
import { mergeLandingAssetRows } from "../../../convex/landingAssetDefinitions";
import { LandingAssetsPage } from "@/features/admin/landing/LandingAssetsPage";
import { CommunityEditorial } from "@/features/landing/LandingReleaseA";
import { LandingPhotoStories } from "@/features/landing/LandingPhotoStories";
import { MerchandiseEditorial } from "@/features/landing/LandingMerchShowcase";
import type { Screen } from "../main";

const sample = "/images/landing-a/season-1-champion-push-rank-rt.webp";
const published = new URLSearchParams(location.search).get("published") === "1";

fixtures["landingAssets:listAdmin"] = {
  sections: mergeLandingAssetRows([]).map((asset) => ({
    _id: null,
    slotKey: asset.slotKey,
    title: asset.label,
    label: asset.label,
    section: asset.section,
    description: asset.description,
    recommendedRatio: asset.recommendedRatio,
    helperText: asset.helperText,
    isRequired: asset.isRequired,
    altText: asset.altText,
    caption: asset.caption,
    isActive: asset.isActive,
    imageUrl: null,
    images: [],
    hasImage: false,
    sliderActive: false,
    updatedAt: null,
  })),
  upcomingEventSlides: [],
};
fixtures["landingAssets:getUpcomingEventInitializationStatus"] = { initialized: true };

const AdminLandingAssets = () => (
  <main className="plp-admin min-h-screen bg-[var(--surface-frame)] p-4 text-[var(--ink)] sm:p-8">
    <LandingAssetsPage />
  </main>
);

const LandingMedia = () => (
  <main className="plp-public plp-home">
    <CommunityEditorial
      image={
        published ? { imageUrl: sample, altText: "Foto contoh (fixture)", caption: null } : undefined
      }
    />
    <LandingPhotoStories
      collection={
        published
          ? {
              status: "ready",
              items: [
                {
                  id: "photo_story_visual-0",
                  imageUrl: sample,
                  label: "Caption contoh (fixture)",
                  altText: "Foto contoh (fixture)",
                  description: "",
                },
              ],
            }
          : { status: "empty" }
      }
    />
    {/* Without a publication production shows the bundled archive shirts (unavailable state). */}
    <MerchandiseEditorial
      products={
        published
          ? [
              {
                slug: "kaos-contoh",
                name: "Kaos Contoh (fixture)",
                category: "apparel",
                categoryLabel: "Apparel",
                status: "available",
                shortDescription: "Deskripsi contoh dari fixture.",
                priceLabel: "Rp0 (fixture)",
                isFeatured: false,
                landingSortOrder: 1,
                coverUrl: sample,
                coverAlt: "Cover contoh (fixture)",
                images: [{ src: sample, alt: "Cover contoh (fixture)" }],
                createdAt: Date.parse("2026-12-01T00:00:00Z"),
              },
            ]
          : undefined
      }
      unavailable={!published}
    />
  </main>
);

export const screens: Screen[] = [
  { path: "/admin-landing-assets", component: AdminLandingAssets, states: ["verified"], label: "admin landing assets", bare: true },
  { path: "/landing-media", component: LandingMedia, states: ["verified"], label: "landing media sync", bare: true },
];
