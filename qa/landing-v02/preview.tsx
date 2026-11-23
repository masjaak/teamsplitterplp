import "../../src/styles.css";
import "../../src/features/landing/publicLanding.css";
import React from "react";
import { createRoot } from "react-dom/client";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { PublicLandingContent } from "../../src/features/landing/LandingPageContent";
import {
  previewActivityCards,
  previewPhotoStories,
} from "../../src/features/landing/landingEditorialPreview";
import { buildChampionShowcaseSlide } from "../../src/lib/homepage-slides";
import type { PublicLandingProps } from "../../src/features/landing/landingTypes";

// Isolated QA specimens use the presentation props. This entry is outside the production route tree.
const props: PublicLandingProps = {
  activityCards: { status: "ready", items: previewActivityCards },
  photoStories: { status: "ready", items: previewPhotoStories },
  settings: {
    sosmedLinks: [],
    championShowcases: [
      buildChampionShowcaseSlide({
        id: "qa-season2",
        championTeamName: "Kredit Immortal",
        seasonLabel: "Season 2",
        title: "Champion",
        imageUrl: "/qa/landing-v02/assets/champion.webp",
        isActive: true,
      }),
      buildChampionShowcaseSlide({
        id: "qa-season1",
        championTeamName: "Awal ceritanya",
        seasonLabel: "Season 1",
        title: "Champions",
        imageUrl: "/qa/landing-v02/assets/season1.webp",
        isActive: true,
      }),
    ],
  },
  activeSnapshot: {
    _id: "qa-only",
    name: "QA specimen",
    status: "active",
    uploadedBy: "QA",
    uploadedAt: 1791504000000,
    totalMembers: 5,
    totalCities: 2,
    totalProvinces: 2,
    coverage: 100,
    data: JSON.stringify({
      cities: [
        {
          city: "Bandung",
          province: "Jawa Barat",
          count: 3,
          lat: -6.9,
          lng: 107.6,
          resolved: true,
          members: [],
        },
        {
          city: "Semarang",
          province: "Jawa Tengah",
          count: 2,
          lat: -6.9,
          lng: 110.4,
          resolved: true,
          members: [],
        },
      ],
      provinces: [],
    }),
  },
  dist: { totalMembers: 5, totalCities: 2, totalProvinces: 2, totalClaimed: 5 },
  reviews: [
    {
      displayName: "Omoiyari",
      username: "@omoiyari",
      roleLabel: "MIDLANER NGOPI",
      reviewText:
        "seru banget ini grup PLP, dari awalnya main santai buat fun sampai bisa ngobrolin apa aja.",
    },
    {
      displayName: "QA selection specimen",
      roleLabel: "QA only",
      reviewText: "Contoh pengujian pergantian ulasan. Bukan ulasan member terbit.",
    },
  ],
  showcaseProducts: [
    {
      slug: "qa-official",
      name: "Kaos resmi Pak Login Pak",
      category: "apparel",
      categoryLabel: "Apparel",
      status: "available",
      shortDescription: "Buat hari biasa, bukan cuma pas mabar.",
      priceLabel: null,
      isFeatured: true,
      landingSortOrder: 1,
      coverUrl: "/qa/landing-v02/assets/shirt-black.webp",
      coverAlt: "Hitam",
      images: [
        { src: "/qa/landing-v02/assets/shirt-black.webp", alt: "Hitam" },
        { src: "/qa/landing-v02/assets/shirt-white.webp", alt: "Putih" },
      ],
    },
  ],
};
const parameters = new URLSearchParams(location.search || location.hash.slice(1));
const count = Number(parameters.get("count") ?? 3);
if ([0, 1, 2, 3, 5, 20].includes(count)) {
  props.activityCards = {
    status: "ready",
    items: Array.from({ length: count }, (_, index) => ({
      ...previewActivityCards[index % 3],
      id: `qa-${index}`,
    })),
  };
}
const collectionStates = ["loading", "error", "empty"] as const;
const activityState = collectionStates.find((state) => state === parameters.get("activity"));
const galleryState = collectionStates.find((state) => state === parameters.get("gallery"));
if (activityState) props.activityCards = { status: activityState };
if (galleryState) props.photoStories = { status: galleryState };
if (parameters.get("gallery") === "image-failure") {
  props.photoStories = {
    status: "ready",
    items: previewPhotoStories.map((story, index) => ({
      ...story,
      imageUrl: `/qa/landing-v02/assets/missing-photo-${index}.webp`,
    })),
  };
}
const route = createRootRoute({ component: () => <PublicLandingContent {...props} /> });
const router = createRouter({
  routeTree: route,
  history: createMemoryHistory({ initialEntries: ["/"] }),
});
createRoot(document.getElementById("qa-root")!).render(<RouterProvider router={router} />);
