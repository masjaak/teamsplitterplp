import { memo, useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
function useLandingButtons(root: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!root.current) return;
    let disposed = false;
    let cleanup: (() => void) | undefined;
    const runtimeUrl = new URL("/assets/plp-hall/runtime/buttons.mjs", window.location.origin).href;
    void import(/* @vite-ignore */ runtimeUrl)
      .then((module) => {
        if (!disposed) cleanup = module.mountButtons(root.current);
      })
      .catch(() => {});
    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [root]);
}

export const LandingHeroIntro = memo(function LandingHeroIntro() {
  const actionsRef = useRef<HTMLDivElement>(null);
  useLandingButtons(actionsRef);

  return (
    <div className="plp-v063-hero-intro">
      <h1 id="hero-title">
        Selesai urusan.
        <br />
        Saatnya mabar.
      </h1>
      <p>
        Kerjaan beres. Rumah tenang.
        <br />
        Sekarang waktunya ketemu teman satu frekuensi.
      </p>
      <div ref={actionsRef} className="plp-v063-hero-actions">
        <Link
          to="/sign-up"
          className="plp-v063-hero-cta"
          data-plp-button="join"
          aria-label="Gabung Komunitas"
        >
          <span className="plp-v063-button-label is-rest" aria-hidden="true">
            Gabung Komunitas
          </span>
          <span className="plp-v063-button-label is-revealed" aria-hidden="true">
            Gabung Komunitas
          </span>
        </Link>
        <Link
          to="/jadwal"
          className="plp-v063-hero-cta"
          data-plp-button="liquid"
          aria-label="Lihat Jadwal Mabar"
        >
          <span className="plp-v063-button-label" aria-hidden="true">
            Lihat Jadwal Mabar
          </span>
        </Link>
      </div>
    </div>
  );
});

// The native V02 endpoint is the full yellow invitation. The former 260svh
// marquee/circle sequence clipped copy during normal desktop scrolling; keep
// the final visual directly accessible, including on slow devices and keyboard.
export function FinalCta() {
  const closingRef = useRef<HTMLElement>(null);
  useLandingButtons(closingRef);
  return (
    <section ref={closingRef} className="plp-closing plp-closing--stable" id="join" aria-labelledby="final-cta-title">
      <div className="plp-closing-stage">
        <div className="plp-closing-invitation">
          <img className="plp-cta-mark" src="/plp-logo.png" width={64} height={64} alt="" />
          <h2 id="final-cta-title">
            BESOK SIBUK LAGI.
            <br />
            MALAM INI, MABAR DULU.
          </h2>
          <p>Ada tempat buat bapak yang masih suka main.</p>
          <div className="plp-v063-hero-actions">
            <Link
              to="/sign-up"
              className="plp-v063-hero-cta"
              data-plp-button="join"
              aria-label="Gabung Komunitas"
            >
              <span className="plp-v063-button-label is-rest" aria-hidden="true">
                Gabung Komunitas
              </span>
              <span className="plp-v063-button-label is-revealed" aria-hidden="true">
                Gabung Komunitas
              </span>
            </Link>
          </div>
          <Link to="/sign-in" className="plp-closing-login">
            Masuk PLP Apps
          </Link>
        </div>
      </div>
    </section>
  );
}

// Legacy exports are preserved for non-Landing consumers during the V02 presentation cutover.
export { LandingHero, TeamLogoStrip, SectionIntro, ImagePanel, MapStat, AppCell } from "./LandingLegacySections";
export type { PublicStat } from "./LandingLegacySections";
