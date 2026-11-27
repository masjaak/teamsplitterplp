import { createRoot } from "react-dom/client";
import { LandingPhotoStories } from "../../src/features/landing/LandingPhotoStories";
import { EditorialReviews } from "../../src/features/landing/EditorialReviews";
import summary from "./baseline/public-summary.json";
import "../../src/styles.css";
import "../../src/features/landing/publicLanding.css";
import "../../src/features/landing/landingReleaseA.css";
import "../../src/features/landing/landingEditorial.css";

const stories = ["#3b4b5b", "#5b3b3b", "#3b5b3b"].map((color, i) => ({
  id: `qa-only-${i}`,
  label: `QA ONLY ${i + 1}`,
  altText: `QA ONLY synthetic test image ${i + 1}`,
  description: "QA ONLY, never member content",
  imageUrl: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="${color}"/><text x="800" y="600" text-anchor="middle" fill="white" font-size="100">QA ONLY ${i + 1}</text></svg>`)}`,
}));
const empty = new URLSearchParams(location.search).has("empty");
createRoot(document.getElementById("root")!).render(
  <main className="plp-public plp-home">
    <div style={{ height: "100vh", background: "#171815", color: "white" }}>
      QA ONLY · synthetic Gallery images · actual anonymous public reviews
    </div>
    <LandingPhotoStories
      collection={empty ? { status: "empty" } : { status: "ready", items: stories }}
    />
    <div data-after-gallery style={{ height: "100vh", background: "#171815", color: "white" }}>
      QA ONLY · natural release after final hold
    </div>
    <section id="reviews" className="plp-release-a plp-a-reviews">
      <EditorialReviews reviews={summary.reviews} loading={false} />
    </section>
    <div style={{ height: "100vh" }} />
  </main>,
);
