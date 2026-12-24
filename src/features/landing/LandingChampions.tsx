import { useState } from "react";
import { useStoryScroll } from "./useStoryScroll";
import type { ChampionShowcaseSlideResolved } from "@/lib/homepage-slides";
import { buildChampionShowcaseSlide, selectPublicChampionShowcases } from "@/lib/homepage-slides";

// Verified native member carousel ibCf3 / v1bm9 / j2mXhj; no result dates or scores asserted.
const VERIFIED_SEASONS = (
  [
    [1, "Push Rank RT", "season-1-champion-push-rank-rt"],
    [2, "Kredit Immortal", "season-2-champion-kredit-immortal"],
    [3, "Kerja Bakti Turtle", "season-3-champion-kerja-bakti-turtle"],
  ] as const
).map(([season, winner, asset]) =>
  buildChampionShowcaseSlide({
    id: `verified-season-${season}`,
    championTeamName: winner,
    seasonLabel: `Season ${season}`,
    subtitle: "Juara turnamen PLP.",
    imageUrl: `/images/landing-a/${asset}.webp`,
    isActive: true,
  }),
);

export function LandingChampions({
  slides: source,
  loading = false,
  unavailable = false,
}: {
  slides: ChampionShowcaseSlideResolved[];
  loading?: boolean;
  unavailable?: boolean;
}) {
  const published = selectPublicChampionShowcases(source);
  const slides = [
    ...VERIFIED_SEASONS.map(
      (verified) => published.find((item) => item.seasonLabel === verified.seasonLabel) ?? verified,
    ),
    ...published.filter(
      (item) => !VERIFIED_SEASONS.some((verified) => item.seasonLabel === verified.seasonLabel),
    ),
  ];
  const [selected, setSelected] = useState(0);
  const { track, stage, enhanced, select } = useStoryScroll(slides.length, setSelected);
  const [failed, setFailed] = useState<string>();
  const [artworkLoaded, setArtworkLoaded] = useState(false);
  const slide = slides[selected] ?? slides[0];
  const mediaKey = `${slide.id}:${slide.imageUrl}:${slide.mobileImageUrl}`;
  return (
    <section
      className="plp-release-a plp-champions-section"
      aria-labelledby="champions-title"
      id="champions"
    >
      <div ref={track} className="plp-champions-track" data-scroll-driven={enhanced}>
        <div ref={stage} className="plp-champions-stage">
          <div className="plp-champions-slide">
            <div key={slide.id} className="plp-champions-artwork">
              {failed === mediaKey ? (
                <p className="self-center p-4" role="status">
                  Artwork belum dapat dimuat. {slide.seasonLabel} · {slide.championTeamName}
                </p>
              ) : (
                <picture key={mediaKey}>
                  {slide.mobileImageUrl && (
                    <source media="(max-width:767px)" srcSet={slide.mobileImageUrl} />
                  )}
                  <img
                    src={slide.imageUrl ?? undefined}
                    alt={`${slide.championTeamName}, ${slide.seasonLabel}`}
                    width={1400}
                    height={788}
                    loading="lazy"
                    onLoad={() => setArtworkLoaded(true)}
                    onError={() => setFailed(mediaKey)}
                  />
                </picture>
              )}
            </div>
            <div className="plp-champions-copy">
              <h2 id="champions-title">
                MALAM YANG
                <br />
                JADI CERITA.
              </h2>
              <p>
                Ada yang bawa pulang trophy.
                <br />
                Semua bawa pulang cerita.
              </p>
              <div key={slide.id} className="plp-champions-result">
                <h3>{slide.championTeamName}</h3>
                <p>
                  {slide.seasonLabel} · {slide.subtitle ?? slide.title}
                </p>
              </div>
              {slides.length > 0 && (
                <div className="plp-champions-selectors" aria-label="Pilih pencapaian">
                  {slides.map((item) => (
                    <button
                      type="button"
                      key={item.id}
                      aria-pressed={item.id === slide.id}
                      onClick={() => select(slides.indexOf(item))}
                    >
                      <strong>{item.championTeamName}</strong>
                      <span>
                        {item.seasonLabel} · {item.subtitle ?? item.title}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {!published.length && (
                <p className="sr-only" role="status">
                  {loading
                    ? "Memuat riwayat juara…"
                    : unavailable
                      ? "Riwayat juara tidak tersedia saat ini. Menampilkan arsip juara terverifikasi."
                      : "Riwayat juara terbaru belum tersedia."}
                </p>
              )}
              <a className="plp-a-button" href="/history">
                Lihat riwayat kompetisi
              </a>
            </div>
          </div>
          {/* The visible artwork is lazy: until it loads, the visitor is not near this section. */}
          {slides
            .filter((_, index) => artworkLoaded && Math.abs(index - slides.indexOf(slide)) === 1)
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
        </div>
      </div>
    </section>
  );
}
