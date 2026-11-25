import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { rebaseStoryProgress, storyIndex, type ManualStoryAnchor } from "./photoStoryProgress";
import type { LandingEditorialCollection, PhotoStory } from "./landingEditorialTypes";

const EMPTY_STORIES: PhotoStory[] = [];

export function LandingPhotoStories({
  collection,
  children,
}: {
  collection: LandingEditorialCollection<PhotoStory>;
  children?: ReactNode;
}) {
  const stories = collection.status === "ready" ? collection.items : EMPTY_STORIES;
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const physical = useRef(0);
  const anchor = useRef<ManualStoryAnchor | undefined>(undefined);
  const overflow = useRef<{ id: string; physical: number } | undefined>(undefined);
  const selectedRef = useRef<string | undefined>(undefined);
  const [enhanced, setEnhanced] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [previous, setPrevious] = useState<PhotoStory | undefined>(undefined);
  const [pending, setPending] = useState<PhotoStory | undefined>(undefined);
  const [message, setMessage] = useState<string>();
  const [showAll, setShowAll] = useState(false);
  const story = stories.find((item) => item.id === selected) ?? stories[0];

  useEffect(() => {
    if (!stories.length) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const read = () => {
      frame = 0;
      if (!track.current || !stage.current) return;
      const height = stage.current.getBoundingClientRect().height;
      track.current.style.setProperty("--plp-story-stage-height", `${height}px`);
      track.current.style.setProperty("--plp-story-travel", `${window.innerHeight * 1.5}px`);
      const enabled =
        !reduceMotion.matches &&
        window.innerWidth >= 1024 &&
        window.innerHeight >= height - 1 &&
        stories.length > 1;
      setEnhanced((current) => (current === enabled ? current : enabled));
      if (!enabled) return;
      const raw = (80 - track.current.getBoundingClientRect().top) / (window.innerHeight * 1.5);
      const progress = Math.max(0, Math.min(1, raw));
      physical.current = progress;
      if (
        overflow.current &&
        Math.abs(progress - overflow.current.physical) < 1 / Math.min(3, stories.length) &&
        raw >= 0 &&
        raw <= 1
      )
        return;
      overflow.current = undefined;
      if ((raw < 0 || raw > 1) && anchor.current) return;
      const next =
        stories[storyIndex(rebaseStoryProgress(progress, anchor.current), stories.length)];
      if (next && next.id !== selectedRef.current) {
        const old = stories.find((item) => item.id === selectedRef.current);
        setPrevious(old);
        selectedRef.current = next.id;
        setSelected(next.id);
      }
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(read);
    };
    const observer =
      typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(schedule);
    if (stage.current) observer?.observe(stage.current);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    reduceMotion.addEventListener("change", schedule);
    schedule();
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      reduceMotion.removeEventListener("change", schedule);
    };
  }, [stories]);

  useEffect(() => {
    if (!stories.some((item) => item.id === selectedRef.current)) {
      const next = stories[0];
      selectedRef.current = next?.id;
      setSelected(next?.id);
      setPrevious(undefined);
      setPending(undefined);
      setMessage(undefined);
    }
  }, [stories]);

  if (collection.status !== "ready" || !story) {
    const state = collection.status === "ready" ? "empty" : collection.status;
    const message = {
      loading: "Memuat cerita member...",
      error: "Cerita komunitas tidak tersedia saat ini.",
      empty: "Cerita foto member belum tersedia.",
    }[state];

    return (
      <section
        className="plp-editorial-section plp-photo-section"
        id="gallery"
        data-empty="true"
        aria-labelledby="gallery-title"
      >
        <div className="plp-photo-stage plp-photo-stage--status" data-gallery-state={state}>
          <img
            className="plp-photo-empty-emblem"
            src="/plp-logo.png"
            width={256}
            height={256}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
          />
          <div className="plp-photo-overlay">
            <GalleryHeading />
            <div
              className="plp-photo-selectors plp-photo-selectors--empty"
              role="group"
              aria-label="Pilih cerita foto"
            >
              <span className="plp-photo-selector-placeholder" aria-hidden="true" />
              <span className="plp-photo-empty-selector-copy">
                <span
                  className="plp-photo-empty-status"
                  role={state === "error" ? "alert" : "status"}
                >
                  {message}
                </span>
                {state !== "loading" ? (
                  <Link className="plp-photo-empty-link" to="/about">
                    Kenali komunitas PLP
                  </Link>
                ) : null}
              </span>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (!story) return null;
  const selectedIndex = stories.findIndex((item) => item.id === story.id);
  const shortcuts =
    stories.length > 3 && selectedIndex >= 3
      ? [...stories.slice(0, 2), story]
      : stories.slice(0, 3);
  const choose = (item: PhotoStory) => {
    if (item.id === story.id || pending?.id === item.id) return;
    setMessage(undefined);
    if (!item.imageUrl) {
      commit(item);
      return;
    }
    setPending(item);
  };
  const commit = (item: PhotoStory) => {
    const progress = track.current
      ? Math.max(
          0,
          Math.min(
            1,
            (80 - track.current.getBoundingClientRect().top) / (window.innerHeight * 1.5),
          ),
        )
      : physical.current;
    const index = stories.findIndex((story) => story.id === item.id);
    physical.current = progress;
    anchor.current = { physical: progress, selected: (index + 0.5) / Math.min(3, stories.length) };
    overflow.current = index >= 3 ? { id: item.id, physical: progress } : undefined;
    setPrevious(story);
    selectedRef.current = item.id;
    setSelected(item.id);
    setPending(undefined);
    setMessage(undefined);
  };
  const failPending = () => {
    setPending(undefined);
    setMessage("Foto tidak dapat dimuat. Cerita sebelumnya tetap dipilih.");
  };

  return (
    <section
      className="plp-editorial-section plp-photo-section"
      id="gallery"
      aria-labelledby="gallery-title"
    >
      <div ref={track} className="plp-photo-track" data-scroll-driven={enhanced}>
        <div ref={stage} className="plp-photo-stage">
          <div className="plp-photo-media">
            {previous &&
              previous.id !== story.id &&
              stories.some((item) => item.id === previous.id) && (
                <Story story={previous} hidden onAnimationEnd={() => setPrevious(undefined)} />
              )}
            <Story
              key={story.id}
              story={story}
              entering={Boolean(previous && previous.id !== story.id)}
              onImageError={() => {
                if (previous && previous.id !== story.id) {
                  selectedRef.current = previous.id;
                  setSelected(previous.id);
                  setPrevious(undefined);
                  setMessage("Foto tidak dapat dimuat. Cerita sebelumnya tetap dipilih.");
                } else {
                  setMessage("Foto ini tidak dapat dimuat.");
                }
              }}
            />
          </div>
          <div className="plp-photo-overlay">
            <GalleryHeading>{children}</GalleryHeading>
            {stories.length > 1 ? (
              <div className="plp-photo-selectors" role="group" aria-label="Pilih cerita foto">
                {(showAll ? stories : shortcuts).map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    aria-pressed={item.id === story.id}
                    onClick={() => choose(item)}
                  >
                    <StoryThumbnail key={item.imageUrl ?? "no-image"} story={item} />
                    <span>
                      <strong>{item.label}</strong>
                      <small>{item.id === story.id ? "Dipilih" : "Lihat cerita"}</small>
                    </span>
                  </button>
                ))}
                {stories.length > 3 ? (
                  <button
                    type="button"
                    className="plp-all-stories"
                    aria-expanded={showAll}
                    onClick={() => setShowAll((value) => !value)}
                  >
                    {showAll ? "Ringkas cerita" : `Semua cerita (${stories.length})`}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
          {pending ? (
            <>
              <p className="plp-photo-status" role="status">
                Memuat cerita: {pending.label}
              </p>
              <img
                data-story-preload="true"
                className="plp-photo-preload"
                src={pending.imageUrl ?? undefined}
                alt=""
                onLoad={() => commit(pending)}
                onError={failPending}
              />
            </>
          ) : null}
          {message ? (
            <p className="plp-photo-status" role="alert">
              {message}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function GalleryHeading({ children }: { children?: ReactNode }) {
  return (
    <div className="plp-photo-copy">
      <h2 className="plp-photo-heading" id="gallery-title">
        KEGIATAN
        <br />
        MEMBER.
      </h2>
      <p className="plp-photo-lede">Momen bersama, di luar hasil pertandingan.</p>
      {children}
    </div>
  );
}

function StoryThumbnail({ story }: { story: PhotoStory }) {
  const [failed, setFailed] = useState(false);
  if (!story.imageUrl || failed) {
    return <span className="plp-photo-selector-placeholder" aria-hidden="true" />;
  }

  return (
    <img
      src={story.imageUrl}
      alt=""
      width={48}
      height={48}
      loading="lazy"
      style={{ objectPosition: story.objectPosition ?? "center" }}
      onError={() => setFailed(true)}
    />
  );
}

function Story({
  story,
  hidden = false,
  entering = false,
  onImageError,
  onAnimationEnd,
}: {
  story: PhotoStory;
  hidden?: boolean;
  entering?: boolean;
  onImageError?: () => void;
  onAnimationEnd?: () => void;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <figure
      className={`plp-photo-story${entering ? " is-entering" : ""}${hidden ? " is-hidden" : ""}`}
      aria-hidden={hidden || undefined}
      inert={hidden}
      onAnimationEnd={hidden ? onAnimationEnd : undefined}
    >
      {story.imageUrl && !failed ? (
        <img
          src={story.imageUrl}
          alt={story.altText}
          width={1280}
          height={640}
          loading="lazy"
          decoding="async"
          style={{ objectPosition: story.objectPosition ?? "center" }}
          onError={() => {
            setFailed(true);
            onImageError?.();
          }}
        />
      ) : (
        <div className="plp-photo-placeholder" role="img" aria-label={story.altText}>
          {failed ? "Foto tidak dapat dimuat" : "Foto asli belum tersedia"}
        </div>
      )}
    </figure>
  );
}
