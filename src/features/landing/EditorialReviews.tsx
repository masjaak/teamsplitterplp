import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Pause, Play } from "lucide-react";
import { getInitialsSafe } from "@/lib/securityText";
import {
  transitionReviewMotion,
  type ReviewMotionEvent,
  type ReviewMotionState,
} from "./landingReviewUtils";
import type { PublicReview } from "./landingReviewUtils";

const REVIEW_AUTOPLAY_MS = 7000;
const REVIEW_CROSSFADE_MS = 420;
const reviewKey = (review: PublicReview) =>
  `${review.username ?? review.displayName}:${review.createdAt ?? review.reviewText}`;
const isRotationControl = (target: EventTarget | null) =>
  target instanceof Element && target.closest("[data-rotation-control='true']") !== null;

export function EditorialReviews({
  reviews,
  loading,
  error = false,
}: {
  reviews: PublicReview[];
  loading: boolean;
  error?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const pauseReasons = useRef(new Set<string>());
  const reducedMotion = useRef(false);
  const transitionTimer = useRef<number | undefined>(undefined);
  const advanceReview = useRef<() => void>(() => {});
  const [selected, setSelected] = useState<string | null>(null);
  const [previous, setPrevious] = useState<PublicReview>();
  const [userPaused, setUserPaused] = useState(false);
  const [motionState, setMotionState] = useState<ReviewMotionState>("auto");
  const review = reviews.find((item) => reviewKey(item) === selected) ?? reviews[0];
  const hasReview = Boolean(review);
  const selectedKey = review ? reviewKey(review) : null;
  const selectedIndex = Math.max(
    0,
    reviews.findIndex((item) => reviewKey(item) === selectedKey),
  );
  const firstDotIndex = Math.min(Math.max(selectedIndex - 1, 0), Math.max(reviews.length - 3, 0));
  const visibleReviews = reviews.slice(firstDotIndex, firstDotIndex + 3);

  const syncMotion = useCallback(() => {
    setMotionState((state) => {
      if (reducedMotion.current) return transitionReviewMotion(state, "reduce");
      if (state === "reduced") {
        const restored = transitionReviewMotion(state, "restore");
        return pauseReasons.current.size ? transitionReviewMotion(restored, "pause") : restored;
      }
      const event: ReviewMotionEvent = pauseReasons.current.size ? "pause" : "resume";
      return transitionReviewMotion(state, event);
    });
  }, []);

  const setPauseReason = useCallback(
    (reason: string, paused: boolean) => {
      if (paused) pauseReasons.current.add(reason);
      else pauseReasons.current.delete(reason);
      syncMotion();
    },
    [syncMotion],
  );

  const selectReview = useCallback(
    (next: PublicReview) => {
      const nextKey = reviewKey(next);
      if (nextKey === selectedKey) return;
      if (transitionTimer.current !== undefined) window.clearTimeout(transitionTimer.current);
      setPrevious(review);
      setSelected(nextKey);
      transitionTimer.current = window.setTimeout(
        () => setPrevious(undefined),
        REVIEW_CROSSFADE_MS,
      );
    },
    [review, selectedKey],
  );

  advanceReview.current = () => {
    selectReview(reviews[(selectedIndex + 1) % reviews.length]);
  };

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      reducedMotion.current = preference.matches;
      syncMotion();
    };
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, [syncMotion]);

  useEffect(() => {
    const carousel = root.current;
    if (!carousel) return;
    const visibility = () => setPauseReason("hidden", document.visibilityState === "hidden");
    visibility();
    const observer =
      typeof IntersectionObserver === "undefined"
        ? undefined
        : new IntersectionObserver(([entry]) => setPauseReason("offscreen", !entry.isIntersecting));
    setPauseReason("offscreen", Boolean(observer));
    observer?.observe(carousel);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [setPauseReason, hasReview]);

  useEffect(() => {
    if (motionState !== "auto" || loading || error || reviews.length < 2 || !selectedKey) return;
    const timer = window.setTimeout(() => advanceReview.current(), REVIEW_AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [error, loading, motionState, selectedKey, reviews.length]);

  useEffect(
    () => () => {
      if (transitionTimer.current !== undefined) window.clearTimeout(transitionTimer.current);
    },
    [],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (
      (event.key !== "ArrowLeft" && event.key !== "ArrowRight") ||
      isRotationControl(event.target) ||
      reviews.length < 2
    )
      return;
    event.preventDefault();
    const index = Math.max(
      0,
      reviews.findIndex((item) => reviewKey(item) === selectedKey),
    );
    const offset = event.key === "ArrowRight" ? 1 : -1;
    selectReview(reviews[(index + offset + reviews.length) % reviews.length]);
  };

  if (!review) {
    if (loading) return <p role="status">Memuat ulasan member…</p>;
    if (error) return <p role="alert">Ulasan tidak dapat dimuat saat ini.</p>;
    return (
      <div className="plp-editorial-review plp-editorial-review--empty" role="status">
        <span className="plp-editorial-quote-mark" aria-hidden="true">
          “
        </span>
        <p>Ulasan member akan tampil setelah tersedia untuk publik.</p>
      </div>
    );
  }

  return (
    <div
      ref={root}
      className="plp-editorial-review"
      role="region"
      aria-label="Ulasan member PLP"
      aria-roledescription="carousel"
      onFocusCapture={(event) => setPauseReason("focus", !isRotationControl(event.target))}
      onBlurCapture={(event) => {
        const next = event.relatedTarget;
        setPauseReason(
          "focus",
          next instanceof Element &&
            Boolean(root.current?.contains(next)) &&
            !isRotationControl(next),
        );
      }}
      onKeyDown={onKeyDown}
    >
      <span className="plp-editorial-quote-mark" aria-hidden="true">
        “
      </span>
      <div
        className="plp-editorial-review-quotes"
        aria-live={motionState === "auto" ? "off" : "polite"}
      >
        {previous && motionState !== "reduced" ? (
          <ReviewQuote
            key={`${reviewKey(previous)}:${previous.avatarUrl ?? "initials"}:out`}
            review={previous}
            hidden
          />
        ) : null}
        <ReviewQuote
          key={`${reviewKey(review)}:${review.avatarUrl ?? "initials"}`}
          review={review}
          entering={Boolean(previous) && motionState !== "reduced"}
        />
      </div>
      {reviews.length > 1 ? (
        <div className="plp-editorial-review-controls">
          {motionState !== "reduced" ? (
            <button
              className="plp-editorial-rotation sr-only"
              type="button"
              data-rotation-control="true"
              aria-label={userPaused ? "Lanjutkan putar ulasan" : "Jeda putar ulasan"}
              aria-pressed={userPaused}
              onClick={() => {
                const next = !userPaused;
                setUserPaused(next);
                setPauseReason("manual", next);
              }}
            >
              {userPaused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
            </button>
          ) : null}
          <div className="plp-editorial-dots" role="group" aria-label="Pilih ulasan">
            {visibleReviews.map((item, index) => (
              <button
                key={index}
                type="button"
                aria-label={`Ulasan ${item.displayName}`}
                aria-posinset={firstDotIndex + index + 1}
                aria-setsize={reviews.length}
                aria-pressed={reviewKey(item) === reviewKey(review)}
                onClick={(event) => {
                  if (event.detail > 0) setPauseReason("focus", false);
                  selectReview(item);
                }}
              >
                <span />
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ReviewQuote({
  review,
  hidden = false,
  entering = false,
}: {
  review: PublicReview;
  hidden?: boolean;
  entering?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const safeAvatar = /^https:\/\/[^\s<>"']+$/i.test(review.avatarUrl ?? "")
    ? review.avatarUrl
    : undefined;
  return (
    <figure
      className={`plp-editorial-review-story${entering ? " is-entering" : ""}${hidden ? " is-leaving" : ""}`}
      aria-hidden={hidden || undefined}
      inert={hidden}
    >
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
              {getInitialsSafe(review.displayName)[0]}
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
