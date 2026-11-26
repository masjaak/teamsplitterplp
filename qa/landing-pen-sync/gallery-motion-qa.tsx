import { createRoot } from "react-dom/client";
import "../../src/styles.css";
import { LandingPhotoStories } from "../../src/features/landing/LandingPhotoStories";
import type { PhotoStory } from "../../src/features/landing/landingEditorialTypes";
import "../../src/features/landing/publicLanding.css";
import "../../src/features/landing/landingReleaseA.css";
import "../../src/features/landing/landingEditorial.css";

const colors = [
  ["#5b2b1d", "#f4b942"],
  ["#103946", "#75d3ba"],
  ["#4b2448", "#ed8c9b"],
  ["#27385f", "#85a8f4"],
  ["#4d4420", "#d7d46c"],
];

const stories: PhotoStory[] = colors.map(([start, end], index) => {
  const number = String(index + 1).padStart(2, "0");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900"><defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="${start}"/><stop offset="1" stop-color="${end}"/></linearGradient></defs><rect width="1600" height="900" fill="url(#bg)"/><circle cx="1240" cy="160" r="340" fill="#ffffff" fill-opacity=".15"/><path d="M0 700 520 330l400 320 360-250 320 230v270H0Z" fill="#171815" fill-opacity=".3"/></svg>`;
  return {
    id: `qa-only-story-${number}`,
    label: `QA ONLY · Story ${number}`,
    description: "Synthetic motion QA media; not published member content.",
    altText: `QA ONLY synthetic illustration ${number}; not a real member photograph.`,
    imageUrl: `data:image/svg+xml,${encodeURIComponent(svg)}`,
  };
});

document.documentElement.dataset.qaOnlyGalleryCount = String(stories.length);
createRoot(document.getElementById("qa-gallery-root")!).render(
  <LandingPhotoStories collection={{ status: "ready", items: stories }}>
    <p className="plp-photo-preview-note">QA ONLY · Synthetic media, not member photographs.</p>
  </LandingPhotoStories>,
);
