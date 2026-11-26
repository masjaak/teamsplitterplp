import { createRoot } from "react-dom/client";
import "../../src/styles.css";
import { EditorialReviews } from "../../src/features/landing/EditorialReviews";
import type { PublicReview } from "../../src/features/landing/landingReviewUtils";
import "../../src/features/landing/publicLanding.css";
import "../../src/features/landing/landingReleaseA.css";
import "../../src/features/landing/landingEditorial.css";

const reviews: PublicReview[] = [
  {
    displayName: "Omoiyari",
    username: "@omoiyari",
    roleLabel: "MIDLANER NGOPI",
    reviewText:
      "seru banget ini grup PLP, dari awalnya main santai buat fun sampai bisa ngobrolin apa aja.",
  },
  {
    displayName: "Sahidatmojo",
    username: "@sahidatmojo",
    roleLabel: "DRAFT PICK BAPAK",
    reviewText: "Asik bener ikut grup ini jadi punya temen mabar seumuran wkwkwk",
  },
  {
    displayName: "@r_u_l_l_y9979",
    username: "@r_u_l_l_y9979",
    roleLabel: "Member PLP",
    reviewText: "Komunitas pacc bapacc yang serius tapi fun, solid, hangat, gak toxic.",
  },
];

document.documentElement.dataset.qaOnlyReviews = "native-approved-public-quotes";
createRoot(document.getElementById("qa-reviews-root")!).render(
  <EditorialReviews reviews={reviews} loading={false} />,
);
