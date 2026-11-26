import { createRoot } from "react-dom/client";
import "../../src/styles.css";
import { LandingChampions } from "../../src/features/landing/LandingChampions";
import { buildChampionShowcaseSlide } from "../../src/lib/homepage-slides";
import "../../src/features/landing/publicLanding.css";
import "../../src/features/landing/landingReleaseA.css";
import "../../src/features/landing/landingEditorial.css";

const verified = buildChampionShowcaseSlide({
  id: "qa-only-verified-season-three",
  championTeamName: "Kerja Bakti Turtle", seasonLabel: "Season 3",
  subtitle: "Juara turnamen PLP.", isActive: true,
  imageUrl: "/images/landing-a/season-3-champion-kerja-bakti-turtle.webp",
});
document.documentElement.dataset.qaOnly = "verified-artwork-composition";
createRoot(document.getElementById("qa-champions")!).render(
  <LandingChampions slides={location.search.includes("published") ? [verified] : []} />,
);
