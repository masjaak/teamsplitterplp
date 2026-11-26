import { useState } from "react";
import type { ChampionShowcaseSlideResolved } from "@/lib/homepage-slides";
import { buildChampionShowcaseSlide, selectPublicChampionShowcases } from "@/lib/homepage-slides";

const SEASON_THREE = buildChampionShowcaseSlide({
  id: "verified-season-three",
  championTeamName: "Kerja Bakti Turtle",
  seasonLabel: "Season 3",
  subtitle: "Juara turnamen PLP.",
  imageUrl: "/images/landing-a/season-3-champion-kerja-bakti-turtle.webp",
  isActive: true,
});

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
  const slides = published.length ? published : [SEASON_THREE];
  const [selected, setSelected] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const slide = slides.find((item) => item.id === selected) ?? slides[0];
  const mediaKey = `${slide.id}:${slide.imageUrl}:${slide.mobileImageUrl}`;
  return (
    <section
      className="plp-release-a plp-champions-section"
      aria-labelledby="champions-title"
      id="champions"
    >
      <div className="plp-champions-artwork">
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
        <div>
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
                onClick={() => setSelected(item.id)}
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
                ? "Riwayat juara tidak tersedia saat ini. Menampilkan juara Season 3."
                : "Riwayat juara terbaru belum tersedia."}
          </p>
        )}
        <a className="plp-a-button" href="/history">
          Lihat riwayat kompetisi
        </a>
      </div>
    </section>
  );
}
