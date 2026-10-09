import { useEffect, useRef, useState } from "react";
import { ChevronRight, Crown, Users, X } from "lucide-react";
import { HomepageAutoCarousel } from "./HomepageAutoCarousel";
import { HomepageSlideCta, HomepageSlideMedia } from "./HomeCarouselMedia";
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

  return (
    <>
      {slides.length > 0 ? (
        <section className="mt-5 space-y-3" data-home-champion-section="true">
          <div className="mb-1 flex items-center justify-between px-1">
            <div>
              <p className="eyebrow">Champion Showcase</p>
              <h2 className="text-base font-bold text-[var(--ink)]">Hall of fame lintas season</h2>
            </div>
            <span className="text-[11px] text-[var(--ink-muted)]">{slides.length} season</span>
          </div>
          <HomepageAutoCarousel
            slides={slides}
            ariaLabel="Champion showcase carousel"
            getDotLabel={(slide) => `Tampilkan showcase ${slide.seasonLabel}`}
            renderSlide={(slide) => <HomeChampionShowcaseCard slide={slide} />}
          />
        </section>
      ) : championDetail ? (
        <section className="mt-5">
          <LegacyChampionShowcaseCard
            champPhoto={photoUrl}
            champTeam={champTeam}
            champCaption={caption}
            onOpen={() => setIsDetailOpen(true)}
          />
        </section>
      ) : null}
      {championDetail && (
        <ChampionDetailDialog
          open={isDetailOpen}
          detail={championDetail}
          photoUrl={photoUrl}
          onClose={() => setIsDetailOpen(false)}
        />
      )}
    </>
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

function HomeChampionShowcaseCard({ slide }: { slide: HomeChampionShowcaseSlide }) {
  const copy = getChampionShowcaseOverlayCopy(slide);

  return (
    <article className="overflow-hidden rounded-[24px] border border-[var(--line)] bg-[#1b1826] shadow-[0_14px_28px_rgba(15,23,42,0.12)] sm:rounded-[26px]">
      <div className="relative aspect-[16/9] w-full">
        <HomepageSlideMedia
          imageUrl={slide.imageUrl}
          mobileImageUrl={slide.mobileImageUrl}
          alt={`${slide.seasonLabel} - ${slide.championTeamName}`}
          fallbackLabel={slide.championTeamName}
          kind="champion"
        />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(14,10,21,0.03)_0%,rgba(14,10,21,0.1)_34%,rgba(14,10,21,0.38)_60%,rgba(14,10,21,0.86)_100%)]" />
        <div className="absolute inset-x-0 bottom-0 h-[58%] bg-[radial-gradient(circle_at_bottom,rgba(251,191,36,0.10),transparent_66%)]" />
        <div
          className="relative z-10 flex h-full flex-col justify-end p-3 pb-9 text-white sm:p-4 sm:pb-10 md:p-5 md:pb-11"
          data-home-slide-copy="champion"
        >
          <div className="flex max-w-[74%] flex-col gap-1 sm:max-w-[70%] sm:gap-1.5 md:max-w-[68%]">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span
                className="inline-flex rounded-full bg-amber-300/12 px-2 py-1 text-[10px] font-semibold leading-none tracking-[0.14em] uppercase text-amber-50/90 ring-1 ring-amber-200/16 backdrop-blur-[2px] sm:px-2.5 sm:text-[11px]"
                data-home-slide-badge="champion-season"
              >
                {copy.seasonLabel}
              </span>
              <Crown className="h-3 w-3 text-amber-300/90 sm:h-3.5 sm:w-3.5" aria-hidden />
            </div>
            <p
              className="line-clamp-1 text-[10px] font-semibold tracking-[0.14em] uppercase text-white/66 sm:text-[11px]"
              data-home-slide-label="champion"
            >
              {copy.label}
            </p>
            <h3
              className="line-clamp-2 max-w-[18ch] text-[1.06rem] font-extrabold leading-[1.1] tracking-[-0.015em] sm:text-[1.38rem] md:text-[1.6rem]"
              data-home-slide-title="champion"
            >
              {copy.title}
            </h3>
            {copy.subtitle && (
              <p
                className="hidden max-w-[26ch] line-clamp-1 text-[12px] leading-[1.2] text-white/72 min-[390px]:block sm:max-w-[30ch] sm:text-[13px] md:text-[14px]"
                data-home-slide-subtitle="champion"
              >
                {copy.subtitle}
              </p>
            )}
          </div>
          {slide.ctaHref && slide.ctaLabel && (
            <HomepageSlideCta href={slide.ctaHref} label={slide.ctaLabel} />
          )}
        </div>
      </div>
    </article>
  );
}

function LegacyChampionShowcaseCard({
  champPhoto,
  champTeam,
  champCaption,
  onOpen,
}: {
  champPhoto: string | null;
  champTeam: string;
  champCaption: string | null;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="soft-card-flat group w-full text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(15,23,42,0.12),0_3px_8px_rgba(15,23,42,0.08)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--action)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-frame)] active:translate-y-0"
      aria-label={`Lihat detail tim juara ${champTeam}`}
    >
      {champPhoto ? (
        <div className="relative aspect-[16/9] w-full overflow-hidden">
          <img
            src={champPhoto}
            alt={`Juara — ${champTeam}`}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.015]"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
          <div className="absolute bottom-0 left-0 right-0 p-4 text-white">
            <div className="flex items-center gap-2">
              <Crown className="h-4 w-4 text-amber-400" />
              <p className="text-[11px] font-semibold tracking-wider uppercase">Juara Komunitas</p>
            </div>
            <p className="mt-1 text-lg font-bold leading-tight">{champTeam}</p>
            {champCaption && <p className="mt-1 text-xs text-white/80">{champCaption}</p>}
            <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold text-white ring-1 ring-white/20 backdrop-blur-sm transition-colors group-hover:bg-white/22">
              <Users className="h-3.5 w-3.5" aria-hidden />
              Lihat roster
            </span>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4 p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-[18px] bg-amber-500/15 text-amber-600">
              <Crown className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <p className="eyebrow">Hall of Fame</p>
              <h2 className="text-base font-bold text-[var(--ink)]">{champTeam}</h2>
            </div>
          </div>
          <p className="text-sm text-[var(--ink-secondary)]">{champCaption}</p>
          <div className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[var(--ink)]/8 px-3 py-1 text-[11px] font-semibold text-[var(--ink)] transition-colors group-hover:bg-[var(--ink)]/12">
            <Users className="h-3.5 w-3.5" aria-hidden />
            Lihat detail tim
          </div>
        </div>
      )}
    </button>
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
        className="fixed inset-0 z-40 bg-black/45 transition-opacity"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="champion-detail-title"
        className="fixed inset-x-0 bottom-0 z-50 max-h-[88dvh] overflow-hidden rounded-t-[24px] border border-[var(--line)] bg-[var(--surface)] shadow-2xl sm:inset-0 sm:m-auto sm:h-fit sm:max-h-[86vh] sm:max-w-lg sm:rounded-[28px]"
      >
        <div className="flex justify-center pt-2 sm:hidden">
          <span className="h-1 w-11 rounded-full bg-[var(--line-strong)]" />
        </div>

        <div className="max-h-[88dvh] overflow-y-auto px-4 pb-5 pt-3 sm:max-h-[86vh] sm:px-5 sm:pt-5">
          <div className="flex items-start gap-3">
            {photoUrl ? (
              <div className="h-16 w-24 shrink-0 overflow-hidden rounded-[16px] border border-white/70 bg-[var(--surface-frame)] shadow-sm">
                <img
                  src={photoUrl}
                  alt={`Poster ${detail.teamName}`}
                  className="h-full w-full object-cover"
                />
              </div>
            ) : (
              <div className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px] bg-amber-500/15 text-amber-700">
                <Crown className="h-7 w-7" aria-hidden />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="eyebrow">{detail.tournament}</p>
              <h2
                id="champion-detail-title"
                className="mt-1 text-lg font-extrabold leading-tight text-[var(--ink)]"
              >
                {detail.teamName}
              </h2>
              <p className="mt-1 text-sm font-semibold text-[var(--ink-secondary)]">
                {detail.achievement}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="-mr-2 -mt-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-frame)] hover:text-[var(--ink)]"
              aria-label="Tutup"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>

          <section className="mt-5">
            <div className="flex items-center justify-between gap-3 px-1">
              <p className="text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                Roster
              </p>
              <span className="rounded-full bg-[var(--ink)]/8 px-2.5 py-1 text-[10px] font-semibold text-[var(--ink-secondary)]">
                {detail.players.length} player
              </span>
            </div>

            {detail.players.length > 0 ? (
              <ul className="mt-2 divide-y divide-[color:var(--line)] overflow-hidden rounded-2xl border border-[color:var(--line)] bg-[var(--surface-frame)]">
                {detail.players.map((player) => (
                  <li key={player.name} className="flex items-center gap-3 px-3 py-3">
                    <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-xs font-bold text-[var(--ink-secondary)] shadow-sm">
                      {player.name.trim()[0]?.toUpperCase() ?? "?"}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[var(--ink)]">{player.name}</p>
                      <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{player.role}</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-white/70 px-2.5 py-1 text-[10px] font-semibold text-[var(--ink-secondary)] ring-1 ring-[var(--line)]">
                      {player.role}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-2 rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--surface-frame)] px-4 py-5 text-sm text-[var(--ink-muted)]">
                Roster belum tersedia di data Home.
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
