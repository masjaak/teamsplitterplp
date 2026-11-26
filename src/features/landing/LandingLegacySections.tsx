import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import {
  getLandingAssetImages,
  getLandingAssetUrl,
  type LandingImageAsset,
} from "@/features/landing/landingAssetUtils";
import { buildHeroTeamPool } from "@/features/landing/heroTeamAssets";

const heroTeams = buildHeroTeamPool();
const heroTeamLoop = [heroTeams, heroTeams];
export type PublicStat = { label: string; value: string };

export function LandingHero({ asset, stats }: { asset?: LandingImageAsset; stats: PublicStat[] }) {
  return (
    <section className="plp-hero" aria-labelledby="landing-title" data-plp-reveal="waiting">
      <div className="plp-hero-environment">
        <img
          className="plp-hero-background"
          src={getLandingAssetUrl(asset) ?? "/images/plp-hero-app.png"}
          onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = "/images/plp-hero-app.png"; }}
          alt=""
          loading="eager"
          fetchPriority="high"
        />
        <div className="plp-hero-copy">
          <p className="plp-public-eyebrow">Komunitas MLBB bapak-bapak</p>
          <h1 id="landing-title">
            <span className="plp-hero-line">Mabar rapi, turnamen jalan.</span>
            <span className="plp-hero-line">
              <em>Bapak-bapak</em> tetap solid.
            </span>
          </h1>
          <p>
            Ruang mabar yang tertata untuk bapak-bapak yang baru punya waktu setelah semua urusan
            selesai.
          </p>
          <div className="plp-hero-actions">
            <Link to="/jadwal" className="plp-public-button plp-hero-action-button">
              Lihat jadwal <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link to="/sign-up" className="plp-public-button plp-hero-action-button">
              Gabung komunitas <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </div>
        <div className="plp-hero-bottom">
          {stats.map((stat) => (
            <div key={stat.label}>
              <strong>{stat.value}</strong>
              <span>{stat.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function TeamLogoStrip() {
  return (
    <section
      className="plp-team-strip"
      aria-label="Logo tim komunitas PLP"
      data-plp-reveal="waiting"
    >
      <div className="plp-hero-team-field">
        <div className="plp-hero-team-viewport">
          <div
            className="plp-hero-team-loop"
            data-team-pool-size={heroTeams.length}
            data-team-rendered-count={heroTeams.length}
            role="list"
            aria-label="Tim komunitas PLP"
          >
            {heroTeamLoop.map((teamPool, groupIndex) => {
              const isDuplicate = groupIndex > 0;
              return (
                <div
                  key={isDuplicate ? "duplicate" : "canonical"}
                  className="plp-hero-team-group"
                  data-team-group={isDuplicate ? "duplicate" : "canonical"}
                  aria-hidden={isDuplicate ? "true" : undefined}
                >
                  {teamPool.map((team, index) => (
                    <span
                      key={`${team.name}-${groupIndex}`}
                      className="plp-hero-team-object"
                      role="listitem"
                      data-team-index={index}
                      data-team-canonical={isDuplicate ? "false" : "true"}
                    >
                      <img
                        src={team.image}
                        alt={isDuplicate ? "" : `Logo tim ${team.name}`}
                        loading="eager"
                        decoding="async"
                      />
                    </span>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

export function FinalCta({ asset, loading }: { asset?: LandingImageAsset; loading: boolean }) {
  const image = getLandingAssetImages(asset)[0];
  return (
    <section
      className="plp-public-section plp-cta-section"
      aria-labelledby="final-cta-title"
      data-plp-reveal="waiting"
    >
      <div className="plp-public-container">
        <div className="plp-public-cta">
          <img
            className="plp-cta-background"
            src={image?.imageUrl ?? "/backgroundtimsplitterlandscape.webp"}
            onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = "/backgroundtimsplitterlandscape.webp"; }}
            alt=""
            loading={loading ? "lazy" : "eager"}
          />
          <div className="plp-cta-overlay" aria-hidden="true" />
          <div className="plp-cta-content">
            <img className="plp-cta-mark" src="/plp-logo.png" alt="" />
            <p className="plp-public-eyebrow">Pak Login Pak</p>
            <h2 id="final-cta-title">Siap login bareng PLP?</h2>
            <p>Masuk saat punya waktu. Keluar dari game dengan cerita baru.</p>
            <div className="plp-cta-actions">
              <Link to="/sign-in" className="plp-public-button">
                Masuk PLP Apps <ArrowUpRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function SectionIntro({
  eyebrow,
  title,
  copy,
}: {
  eyebrow: string;
  title: string;
  copy: string;
}) {
  return (
    <div className="plp-section-intro">
      <p className="plp-public-eyebrow">{eyebrow}</p>
      <h2>{title}</h2>
      <p>{copy}</p>
    </div>
  );
}

export function ImagePanel({
  asset,
  fallbackSrc,
  fallbackAlt,
  label,
  icon,
  loading = false,
  className = "",
}: {
  asset?: LandingImageAsset;
  fallbackSrc: string;
  fallbackAlt: string;
  label: string;
  icon: ReactNode;
  loading?: boolean;
  className?: string;
}) {
  const image = getLandingAssetImages(asset)[0];
  const src = image?.imageUrl ?? fallbackSrc;
  return (
    <figure
      className={`plp-image-panel ${className}`}
      aria-label={label}
      data-assets-loading={loading}
    >
      {src ? (
        <img src={src} alt={image?.altText ?? asset?.altText ?? fallbackAlt} loading="eager"
          onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = fallbackSrc; }} />
      ) : (
        <div className="plp-image-loading" aria-label="Memuat visual landing" />
      )}
      {!src ? (
        <figcaption>
          {icon}
          <span>Visual komunitas</span>
        </figcaption>
      ) : null}
      {image?.caption ? <figcaption>{image.caption}</figcaption> : null}
    </figure>
  );
}

export function MapStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="plp-map-stat">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

export function AppCell({
  to,
  eyebrow,
  title,
  body,
  icon,
  children,
}: {
  to: "/jadwal" | "/distribution-map" | "/turnamen" | "/history";
  eyebrow: string;
  title: string;
  body: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <Link to={to} className="plp-app-cell">
      <div className="plp-app-cell-top">
        <span className="plp-object-label">{eyebrow}</span>
        {icon}
      </div>
      <div className="plp-app-cell-preview">{children}</div>
      <div className="plp-app-cell-copy">
        <h3>{title}</h3>
        <p>{body}</p>
        <span className="plp-app-cell-link">
          Buka fitur <ArrowUpRight className="h-4 w-4" aria-hidden />
        </span>
      </div>
    </Link>
  );
}
