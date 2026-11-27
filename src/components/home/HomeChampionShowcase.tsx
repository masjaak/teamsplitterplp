import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Crown, X } from "@phosphor-icons/react/ssr";
import { HomepageAutoCarousel } from "./HomepageAutoCarousel";
import { HomepageSlideMedia } from "./HomeCarouselMedia";
import { isExternalHomepageHref } from "@/lib/homepage-slides";
import type { HomeChampionShowcaseSlide } from "./homeTypes";

type ChampionPlayer = {
  name: string;
  role: string;
};

type ChampionTeamDetail = {
  teamName: string;
  achievement: string;
  tournament: string;
  players: ChampionPlayer[];
};

const DEFAULT_CHAMPION_DETAIL: ChampionTeamDetail = {
  teamName: "KREDIT IMMORTAL",
  achievement: "Champion Season 2",
  tournament: "Tournament Pak Login Pak Season 2",
  players: [
    { name: "frodobagins", role: "Jungler" },
    { name: "Sirfrancis", role: "Jungler" },
    { name: "Kakacuco", role: "Midlaner" },
    { name: "Sheren12", role: "Goldlaner" },
    { name: "BEDEBAH", role: "Explaner" },
    { name: "crispyduck", role: "Roamer Cadangan" },
  ],
};

export function HomeChampionShowcase({
  slides,
  photoUrl,
  storedTeamName,
  caption,
}: {
  slides: HomeChampionShowcaseSlide[];
  photoUrl: string | null;
  storedTeamName: string;
  caption: string | null;
}) {
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const champTeam = storedTeamName || "Juara Komunitas";
  const championDetail =
    photoUrl || storedTeamName || caption ? getChampionDetail(champTeam, caption) : null;

  if (slides.length > 0) {
    return (
      <section className="plp-m-carousel plp-m-carousel--raised" data-home-champion-section="true">
        <HomepageAutoCarousel
          slides={slides}
          ariaLabel="Hall of Champions"
          tone="raised"
          intervalMs={9000}
          startDelayMs={2000}
          getDotLabel={(slide, index) =>
            `${slide.seasonLabel} / ${slide.championTeamName}, slide ${index + 1} dari ${slides.length}`
          }
          renderSlide={(slide) => <HomeChampionShowcaseCard slide={slide} />}
        />
      </section>
    );
  }
  if (!championDetail) return null;

  return (
    <section className="plp-m-carousel plp-m-carousel--raised" data-home-champion-section="true">
      <article className="plp-m-slide">
        <div className="plp-m-slide-media">
          <HomepageSlideMedia
            imageUrl={photoUrl}
            mobileImageUrl={null}
            alt={`Juara — ${champTeam}`}
            fallbackLabel={champTeam}
            kind="champion"
          />
        </div>
        <div className="plp-m-slide-body">
          <p className="plp-m-slide-label">HALL OF CHAMPIONS</p>
          <h2 className="plp-m-slide-title">{champTeam}</h2>
          {caption && <p className="plp-m-slide-text">{caption}</p>}
          <button
            type="button"
            className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
            onClick={() => setIsDetailOpen(true)}
            aria-label={`Lihat roster tim juara ${champTeam}`}
          >
            Lihat roster
          </button>
        </div>
      </article>
      <ChampionDetailDialog
        open={isDetailOpen}
        detail={championDetail}
        photoUrl={photoUrl}
        onClose={() => setIsDetailOpen(false)}
      />
    </section>
  );
}

function normalizeHomepageSlideText(value: string | null | undefined): string {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function isSameHomepageSlideText(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  const normalizedLeft = normalizeHomepageSlideText(left);
  const normalizedRight = normalizeHomepageSlideText(right);
  return normalizedLeft.length > 0 && normalizedLeft === normalizedRight;
}

function includesHomepageSlideText(
  source: string | null | undefined,
  fragment: string | null | undefined,
): boolean {
  const normalizedSource = normalizeHomepageSlideText(source);
  const normalizedFragment = normalizeHomepageSlideText(fragment);
  return (
    normalizedSource.length > 0 &&
    normalizedFragment.length > 0 &&
    normalizedSource.includes(normalizedFragment)
  );
}

function getChampionShowcaseOverlayCopy(slide: HomeChampionShowcaseSlide): {
  seasonLabel: string;
  label: string;
  title: string;
  subtitle: string | null;
} {
  const seasonLabel = slide.seasonLabel.trim();
  const rawLabel = slide.title.trim();
  const title = slide.championTeamName.trim();
  const fallbackLabel = `Champion ${seasonLabel}`;
  const label =
    rawLabel &&
    !isSameHomepageSlideText(rawLabel, seasonLabel) &&
    !includesHomepageSlideText(rawLabel, title)
      ? rawLabel
      : fallbackLabel;
  const rawSubtitle = slide.subtitle?.trim() || null;
  const subtitle =
    rawSubtitle &&
    !isSameHomepageSlideText(rawSubtitle, title) &&
    !isSameHomepageSlideText(rawSubtitle, label)
      ? rawSubtitle
      : null;

  return { seasonLabel, label, title, subtitle };
}

// Pen ibCf3 "PLP / Carousel / Season Champions".
function HomeChampionShowcaseCard({ slide }: { slide: HomeChampionShowcaseSlide }) {
  const copy = getChampionShowcaseOverlayCopy(slide);
  const href = slide.ctaHref;
  return (
    <article className="plp-m-slide">
      <div className="plp-m-slide-media">
        <HomepageSlideMedia
          imageUrl={slide.imageUrl}
          mobileImageUrl={slide.mobileImageUrl}
          alt={`${slide.seasonLabel} - ${slide.championTeamName}`}
          fallbackLabel={slide.championTeamName}
          kind="champion"
        />
      </div>
      <div className="plp-m-slide-body">
        <p className="plp-m-slide-label">HALL OF CHAMPIONS · {copy.seasonLabel}</p>
        <h2 className="plp-m-slide-title">{copy.title}</h2>
        {copy.subtitle && <p className="plp-m-slide-text">{copy.subtitle}</p>}
        {!href && <p className="plp-m-slide-meta">Tautan hasil resmi belum tersedia.</p>}
        {!href ? (
          <button type="button" className="plp-m-btn plp-m-btn--fixed" disabled>
            Lihat Hasil
          </button>
        ) : isExternalHomepageHref(href) ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
          >
            {slide.ctaLabel || "Lihat Hasil"}
          </a>
        ) : (
          <Link to={href} className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed">
            {slide.ctaLabel || "Lihat Hasil"}
          </Link>
        )}
      </div>
    </article>
  );
}

function getChampionDetail(teamName: string, caption: string | null): ChampionTeamDetail {
  const isKnownSeasonTwoChampion =
    teamName.trim().toLowerCase() === DEFAULT_CHAMPION_DETAIL.teamName.toLowerCase();

  if (isKnownSeasonTwoChampion) {
    return {
      ...DEFAULT_CHAMPION_DETAIL,
      teamName,
      achievement: caption?.trim() || DEFAULT_CHAMPION_DETAIL.achievement,
    };
  }

  return {
    teamName,
    achievement: caption?.trim() || "Juara Komunitas",
    tournament: "Pak Login Pak",
    players: [],
  };
}

function ChampionDetailDialog({
  open,
  detail,
  photoUrl,
  onClose,
}: {
  open: boolean;
  detail: ChampionTeamDetail;
  photoUrl: string | null;
  onClose: () => void;
}) {
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    const previousOverflow = document.body.style.overflow;
    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!open) return null;

  return (
    <>
      <button
        type="button"
        onClick={onClose}
        aria-label="Tutup detail tim juara"
        className="plp-m-scrim"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="champion-detail-title"
        className="plp-m-dialog"
      >
        <div className="plp-m-dialog-head">
          {photoUrl ? (
            <img src={photoUrl} alt={`Poster ${detail.teamName}`} className="plp-m-dialog-thumb" />
          ) : (
            <Crown size={28} aria-hidden />
          )}
          <div className="plp-m-dialog-titles">
            <p className="plp-m-list-meta">{detail.tournament}</p>
            <h2 id="champion-detail-title" className="plp-m-section-title">
              {detail.teamName}
            </h2>
            <p className="plp-m-body-secondary">{detail.achievement}</p>
          </div>
          <button type="button" onClick={onClose} className="plp-m-icon-btn" aria-label="Tutup">
            <X size={20} aria-hidden />
          </button>
        </div>
        <h3 className="plp-m-list-meta">Roster · {detail.players.length} player</h3>
        {detail.players.length > 0 ? (
          <ul className="plp-m-list">
            {detail.players.map((player) => (
              <li key={player.name} className="plp-m-list-row">
                <span className="plp-m-subheading">{player.name}</span>
                <span className="plp-m-body-secondary">{player.role}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="plp-m-body-secondary">Roster belum tersedia di data Home.</p>
        )}
      </div>
    </>
  );
}
