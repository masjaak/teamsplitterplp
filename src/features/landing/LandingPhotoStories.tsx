import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useStoryScroll } from "./useStoryScroll";
import type { LandingEditorialCollection, PhotoStory } from "./landingEditorialTypes";

const EMPTY_STORIES: PhotoStory[] = [];

export function LandingPhotoStories({
  collection,
  children,
}: {
  collection: LandingEditorialCollection<PhotoStory>;
  children?: ReactNode;
}) {
  const published = collection.status === "ready" ? collection.items : EMPTY_STORIES;
  const stories = useMemo(() => {
    if (published.length > 3) return published;
    const numbered = published.length > 0 && published.every((item) => /^[1-3]$/.test(item.id));
    return Array.from({ length: 3 }, (_, index): PhotoStory => ({
      label: `Slide ${String(index + 1).padStart(2, "0")}`,
      description: "",
      altText: "Foto asli belum tersedia",
      imageUrl: null,
      ...(numbered ? published.find((item) => item.id === String(index + 1)) : published[index]),
      id: `gallery-slot-${index + 1}`,
    }));
  }, [published]);
  const selectedRef = useRef<string | undefined>(undefined);
  const [selected, setSelected] = useState<string>();
  const [previous, setPrevious] = useState<PhotoStory | undefined>(undefined);
  const [pending, setPending] = useState<PhotoStory | undefined>(undefined);
  const [message, setMessage] = useState<string>();
  const [showAll, setShowAll] = useState(false);
  const story = stories.find((item) => item.id === selected) ?? stories[0];

  const { track, stage, enhanced, select } = useStoryScroll(
    stories.length,
    (index) => {
      const next = stories[index];
      if (!next || next.id === selectedRef.current) return;
      setPrevious(stories.find((item) => item.id === selectedRef.current));
      selectedRef.current = next.id;
      setSelected(next.id);
    },
    stories.length === 3 ? 0.5 : 1,
  );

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

  const collectionMessage =
    collection.status === "loading"
      ? "Memuat cerita member..."
      : collection.status === "error"
        ? "Cerita komunitas tidak tersedia saat ini."
        : published.length === 0
          ? "Cerita foto member belum tersedia."
          : undefined;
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
    select(stories.findIndex((story) => story.id === item.id));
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
      data-empty={published.length === 0 || undefined}
    >
      <div ref={track} className="plp-photo-track" data-scroll-driven={enhanced}>
        <div ref={stage} className="plp-photo-stage" data-gallery-state={collection.status}>
          <div className="plp-photo-media">
            {previous &&
              previous.id !== story.id &&
              stories.some((item) => item.id === previous.id) && (
                <Story story={previous} hidden onAnimationEnd={() => setPrevious(undefined)} />
              )}
            <Story
              key={`${story.id}:${story.imageUrl}`}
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
              <div
                className={`plp-photo-selectors${published.length === 0 ? " plp-photo-selectors--empty" : ""}`}
                role="group"
                aria-label="Pilih cerita foto"
              >
                {(showAll ? stories : shortcuts).map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    aria-pressed={item.id === story.id}
                    data-photo-slot={!item.imageUrl ? "pending" : "published"}
                    onClick={() => choose(item)}
                  >
                    <StoryThumbnail key={item.imageUrl ?? "no-image"} story={item} />
                    <span>
                      <strong>{item.label}</strong>
                      <small>
                        {item.id === story.id
                          ? "Dipilih"
                          : item.imageUrl
                            ? "Lihat cerita"
                            : "Foto belum tersedia"}
                      </small>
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
                {collectionMessage ? (
                  <span className="plp-photo-empty-selector-copy">
                    <span
                      className="plp-photo-empty-status"
                      role={collection.status === "error" ? "alert" : "status"}
                    >
                      {collectionMessage}
                    </span>
                    <Link className="plp-photo-empty-link" to="/about">
                      Kenali komunitas PLP
                    </Link>
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
          {stories
            .filter((_, index) => Math.abs(index - selectedIndex) === 1)
            .map((item) =>
              item.imageUrl ? (
                <link
                  key={item.id}
                  rel="preload"
                  as="image"
                  fetchPriority="low"
                  href={item.imageUrl}
                />
              ) : null,
            )}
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
          loading="eager"
          decoding="async"
          style={{ objectPosition: story.objectPosition ?? "center" }}
          onError={() => {
            setFailed(true);
            onImageError?.();
          }}
        />
      ) : (
        <div
          className="plp-photo-placeholder"
          data-pending-slide={story.id}
          role={story.imageUrl ? "img" : undefined}
          aria-label={story.imageUrl ? story.altText : undefined}
        >
          <span>
            {story.id.startsWith("gallery-slot-") ? `Slide 0${story.id.slice(-1)} · ` : ""}
            {failed ? "Foto tidak dapat dimuat" : "Foto asli belum tersedia"}
          </span>
        </div>
      )}
    </figure>
  );
}
