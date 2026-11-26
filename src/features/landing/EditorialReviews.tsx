import { useState } from "react";
import { getInitialsSafe } from "@/lib/securityText";
import type { PublicReview } from "./landingReviewUtils";

const reviewKey = (review: PublicReview) =>
  `${review.username ?? review.displayName}:${review.createdAt ?? review.reviewText}`;

export function EditorialReviews({
  reviews,
  loading,
  error = false,
}: {
  reviews: PublicReview[];
  loading: boolean;
  error?: boolean;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const review = reviews.find((item) => reviewKey(item) === selected) ?? reviews[0];
  if (!review) {
    if (loading) return <p role="status">Memuat ulasan member…</p>;
    if (error) return <p role="alert">Ulasan tidak dapat dimuat saat ini.</p>;
    return (
      <div className="plp-editorial-review plp-editorial-review--empty" role="status">
        <span className="plp-editorial-quote-mark" aria-hidden="true">“</span>
        <p>Ulasan member akan tampil setelah tersedia untuk publik.</p>
      </div>
    );
  }
  return (
    <div className="plp-editorial-review" aria-label="Ulasan member PLP">
      <ReviewQuote key={`${reviewKey(review)}:${review.avatarUrl ?? "initials"}`} review={review} />
      {reviews.length > 1 && (
        <div className="plp-editorial-dots" aria-label="Pilih ulasan">
          {reviews.map((item) => (
            <button
              key={reviewKey(item)}
              type="button"
              aria-label={`Ulasan ${item.displayName}`}
              aria-pressed={reviewKey(item) === reviewKey(review)}
              onClick={() => setSelected(reviewKey(item))}
            >
              <span />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ReviewQuote({ review }: { review: PublicReview }) {
  const [failed, setFailed] = useState(false);
  const safeAvatar = /^https:\/\/[^\s<>"']+$/i.test(review.avatarUrl ?? "")
    ? review.avatarUrl
    : undefined;
  return (
    <figure className="plp-editorial-review-story">
      <span className="plp-editorial-quote-mark" aria-hidden="true">
        “
      </span>
      <blockquote>{review.reviewText}</blockquote>
      <figcaption>
        <div className="plp-editorial-avatar">
          {safeAvatar && !failed ? (
            <img
              src={safeAvatar}
              alt={`Foto ${review.displayName}`}
              width={56}
              height={56}
              decoding="async"
              onError={() => setFailed(true)}
            />
          ) : (
            <span aria-label={`Avatar ${review.displayName}`}>
              {getInitialsSafe(review.displayName)}
            </span>
          )}
        </div>
        <div>
          <strong>{review.displayName}</strong>
          <p>
            {review.username ? `${review.username} · ` : ""}
            {review.roleLabel}
          </p>
        </div>
      </figcaption>
    </figure>
  );
}
