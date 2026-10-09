import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Users } from "lucide-react";
import { getInitialsSafe } from "@/lib/securityText";
import {
  transitionReviewMotion,
  type PublicReview,
  type ReviewMotionEvent,
  type ReviewMotionState,
} from "@/features/landing/landingReviewUtils";

export function ReviewRail({ reviews, loading }: { reviews: PublicReview[]; loading: boolean }) {
  const railRef = useRef<HTMLDivElement>(null);
  const groupRef = useRef<HTMLDivElement>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [motionState, setMotionState] = useState<ReviewMotionState>("auto");
  const dispatchMotion = useCallback((event: ReviewMotionEvent) => {
    setMotionState((state) => transitionReviewMotion(state, event));
  }, []);

  useEffect(
    () => () => {
      if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      setMotionState((state) => (media.matches ? "reduced" : state === "reduced" ? "auto" : state));
    };
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const scroll = useCallback(
    (direction: number) => {
      const rail = railRef.current;
      if (!rail) return;
      const amount = Math.max(280, Math.min(520, rail.clientWidth * 0.72));
      dispatchMotion("pause");
      if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
      rail.scrollBy({
        left: direction * amount,
        behavior: motionState === "reduced" ? "auto" : "smooth",
      });
      resumeTimerRef.current = setTimeout(() => dispatchMotion("resume"), 900);
    },
    [dispatchMotion, motionState],
  );

  useEffect(() => {
    if (motionState !== "auto" || reviews.length < 2) return;
    let frame = 0;
    let lastTime = 0;
    const tick = (time: number) => {
      const rail = railRef.current;
      const group = groupRef.current;
      const loopWidth = group ? group.offsetWidth + 15 : 0;
      if (rail && loopWidth > 0 && time - lastTime > 32) {
        const next = rail.scrollLeft + 1;
        rail.scrollLeft = next >= loopWidth ? next - loopWidth : next;
        lastTime = time;
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [motionState, reviews.length]);

  const handleBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    const relatedTarget = event.relatedTarget;
    if (!relatedTarget || !event.currentTarget.contains(relatedTarget as Node)) {
      dispatchMotion("resume");
    }
  };

  return (
    <div className="plp-review-rail-wrap">
      <div className="plp-review-controls">
        <span>{loading ? "Memuat review publik..." : `${reviews.length} suara komunitas`}</span>
        <div>
          <button type="button" onClick={() => scroll(-1)} aria-label="Review sebelumnya">
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          <button type="button" onClick={() => scroll(1)} aria-label="Review berikutnya">
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </div>
      {reviews.length > 0 ? (
        <div
          ref={railRef}
          className="plp-reviews-stage-rail"
          role="region"
          tabIndex={0}
          aria-label="Review member PLP"
          aria-roledescription="carousel"
          onMouseEnter={() => dispatchMotion("pause")}
          onMouseLeave={() => dispatchMotion("resume")}
          onFocus={() => dispatchMotion("pause")}
          onBlur={handleBlur}
          onPointerDown={() => dispatchMotion("pause")}
          onPointerUp={() => dispatchMotion("resume")}
          onPointerCancel={() => dispatchMotion("resume")}
        >
          <div className="plp-review-loop">
            <div ref={groupRef} className="plp-review-loop-group" role="group">
              {reviews.map((review, index) => (
                <ReviewCard
                  key={`${review.displayName}-${index}`}
                  review={review}
                  priority={index < 3}
                />
              ))}
            </div>
            <div className="plp-review-loop-group" aria-hidden="true">
              {reviews.map((review, index) => (
                <ReviewCard key={`clone-${review.displayName}-${index}`} review={review} />
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="plp-reviews-empty">
          <Users className="h-6 w-6" aria-hidden />
          <strong>{loading ? "Review sedang dimuat." : "Belum ada review publik."}</strong>
          <span>Suara member akan tampil setelah disetujui untuk publik.</span>
        </div>
      )}
    </div>
  );
}

function ReviewCard({ review, priority = false }: { review: PublicReview; priority?: boolean }) {
  const [avatarFailed, setAvatarFailed] = useState(false);
  const name = formatPublicReviewerName(review.username, review.displayName);
  const showImage = Boolean(review.avatarUrl && !avatarFailed);
  return (
    <figure className={`plp-review-card ${showImage ? "has-image" : "is-fallback"}`}>
      <div className="plp-review-card-media">
        {showImage ? (
          <img
            className="plp-review-card-image"
            src={review.avatarUrl}
            alt=""
            loading={priority ? "eager" : "lazy"}
            decoding="async"
            onError={() => setAvatarFailed(true)}
          />
        ) : (
          <div className="plp-review-fallback" aria-hidden="true">
            <img src="/plp-logo.png" alt="" />
            <span>{getInitialsSafe(name)}</span>
          </div>
        )}
        <div className="plp-review-card-shade" aria-hidden="true" />
        <div className="plp-review-card-top">
          <span className="plp-review-role">{review.roleLabel}</span>
          <span className="plp-review-quote-mark" aria-hidden="true">
            “
          </span>
        </div>
        <figcaption>
          <blockquote>“{review.reviewText}”</blockquote>
          <span>{name}</span>
        </figcaption>
      </div>
    </figure>
  );
}

function formatPublicReviewerName(publicTag: string | undefined, displayName: string) {
  const cleanTag = publicTag?.trim();
  if (!cleanTag) return displayName;
  return cleanTag.startsWith("@") ? cleanTag : `@${cleanTag}`;
}
