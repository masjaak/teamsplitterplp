import { useState } from "react";
import type { ChampionShowcaseSlideResolved } from "@/lib/homepage-slides";
import { selectPublicChampionShowcases } from "@/lib/homepage-slides";

export function LandingChampions({
  slides: source,
  loading = false,
  unavailable = false,
}: {
  slides: ChampionShowcaseSlideResolved[];
  loading?: boolean;
  unavailable?: boolean;
}) {
  const slides = selectPublicChampionShowcases(source);
  const [selected, setSelected] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const slide = slides.find((item) => item.id === selected) ?? slides[0];
  if (!slide) {
    if (loading) {
      return (
        <section className="plp-release-a plp-champions-section" aria-labelledby="champions-title">
          <div className="plp-champions-copy">
            <h2 id="champions-title">
              MALAM YANG
              <br />
              JADI CERITA.
            </h2>
            <p role="status">Memuat riwayat juara…</p>
          </div>
        </section>
      );
    }
    return (
      <section
        className="plp-release-a plp-champions-section"
        id="champions"
        aria-labelledby="champions-title"
      >
        <div className="plp-champions-artwork">
          <img
            src="/images/landing-a/season-3-champion-kerja-bakti-turtle.webp"
            alt="Kerja Bakti Turtle, juara Season 3 PLP"
            width={1672}
            height={941}
            loading="lazy"
            decoding="async"
          />
        </div>
        <div className="plp-champions-copy">
          <h2 id="champions-title">
            MALAM YANG
            <br />
            JADI CERITA.
          </h2>
          <p>Ada yang bawa pulang trophy. Semua bawa pulang cerita.</p>
          <div>
            <h3>Kerja Bakti Turtle</h3>
            <p>Season 3 · Juara turnamen PLP.</p>
          </div>
          <p className="sr-only" role="status">
            {unavailable
              ? "Riwayat juara tidak tersedia saat ini. Menampilkan juara Season 3."
              : "Riwayat juara terbaru belum tersedia."}
          </p>
          <a className="plp-a-button" href="/history">
            Lihat riwayat kompetisi
          </a>
        </div>
      </section>
    );
  }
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
              alt={`${slide.seasonLabel} · ${slide.championTeamName}`}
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
        {slides.length > 1 && (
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
        <a className="plp-a-button" href="/history">
          Lihat riwayat kompetisi
        </a>
      </div>
    </section>
  );
}
