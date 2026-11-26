import { memo, useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";

type ClosingMotionState = {
  state: string;
  textX: number;
  textOpacity: number;
  symbolOpacity: number;
  symbolScale: number;
  circleScale: number;
  finalOpacity: number;
  finalY: number;
  footerOpacity: number;
  footerY: number;
};

type ClosingMotion = (
  progress: number,
  width: number,
  height: number,
  textWidth: number,
) => ClosingMotionState;

type ClosingMotionModule = { closingState: ClosingMotion };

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

export function FinalCta() {
  const closingRef = useRef<HTMLElement>(null);
  useLandingButtons(closingRef);
  useEffect(() => {
    const section = closingRef.current;
    if (!section) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const invitation = section.querySelector<HTMLElement>(".plp-closing-invitation");
    const text = section.querySelector<HTMLElement>(".plp-closing-prelude p");
    const symbol = section.querySelector<HTMLElement>(".plp-closing-symbol img");
    const circle = section.querySelector<HTMLElement>(".plp-closing-circle");
    const footer = section.querySelector<HTMLElement>(".plp-closing-footer");
    if (!invitation || !text || !symbol || !circle || !footer) return;

    let request = 0;
    let disposed = false;
    let keyboard = false;
    let closingMotion: ClosingMotion | undefined;
    const draw = () => {
      request = 0;
      const enabled =
        Boolean(closingMotion) && !preference.matches && !keyboard && innerHeight > 620;
      section.dataset.enhanced = String(enabled);
      if (!enabled || !closingMotion) {
        section.removeAttribute("data-motion-state");
        invitation.style.removeProperty("opacity");
        invitation.style.removeProperty("transform");
        invitation.style.removeProperty("visibility");
        text.style.removeProperty("transform");
        text.style.removeProperty("opacity");
        symbol.style.removeProperty("transform");
        symbol.style.removeProperty("opacity");
        circle.style.removeProperty("transform");
        footer.style.removeProperty("opacity");
        footer.style.removeProperty("transform");
        footer.style.removeProperty("visibility");
        return;
      }

      const progress = Math.max(
        0,
        Math.min(1, -section.getBoundingClientRect().top / (innerHeight * 1.6)),
      );
      const state = closingMotion(progress, innerWidth, innerHeight, text.scrollWidth);
      section.dataset.motionState = state.state;
      text.style.transform = `translateX(${state.textX}px)`;
      text.style.opacity = String(state.textOpacity);
      symbol.style.transform = `scale(${state.symbolScale})`;
      symbol.style.opacity = String(state.symbolOpacity);
      circle.style.transform = `scale(${state.circleScale})`;
      invitation.style.opacity = String(state.finalOpacity);
      invitation.style.transform = `translateY(${state.finalY}px)`;
      invitation.style.visibility = state.finalOpacity > 0.9 ? "visible" : "hidden";
      footer.style.opacity = String(state.footerOpacity);
      footer.style.transform = `translateY(${state.footerY}px)`;
      footer.style.visibility = state.footerOpacity > 0 ? "visible" : "hidden";
    };
    const schedule = () => {
      if (!disposed && !request) request = requestAnimationFrame(draw);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Tab") {
        keyboard = true;
        draw();
      }
    };
    const runtimeUrl = new URL("/assets/plp-hall/runtime/scene-state.mjs", location.origin).href;
    void import(/* @vite-ignore */ runtimeUrl)
      .then((module: ClosingMotionModule) => {
        if (!disposed) {
          closingMotion = module.closingState;
          schedule();
        }
      })
      .catch((error: unknown) => {
        if (!disposed) {
          section.dataset.motionState = "static-fallback";
          console.error("[PLP Closing] Motion runtime unavailable", error);
        }
      });

    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("keydown", onKey);
    preference.addEventListener("change", schedule);
    schedule();
    return () => {
      disposed = true;
      cancelAnimationFrame(request);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("keydown", onKey);
      preference.removeEventListener("change", schedule);
    };
  }, []);

  return (
    <section ref={closingRef} className="plp-closing" id="join" aria-labelledby="final-cta-title">
      <div className="plp-closing-stage">
        <div className="plp-closing-circle" aria-hidden="true" />
        <div className="plp-closing-symbol" aria-hidden="true">
          <img src="/assets/plp-hall/hero/mark-mono.png" width={200} height={200} alt="" />
        </div>
        <div className="plp-closing-prelude" aria-hidden="true">
          <p>PAK, NANTI MALAM LOGIN LAGI?</p>
        </div>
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
        <div className="plp-closing-footer">
          <span>PAK LOGIN PAK © 2026</span>
          <span>Urusan beres. Room siap.</span>
          <a href="#home">Kembali ke atas</a>
        </div>
      </div>
    </section>
  );
}

// Legacy exports are preserved for non-Landing consumers during the V02 presentation cutover.
export {
  LandingHero,
  TeamLogoStrip,
  SectionIntro,
  ImagePanel,
  MapStat,
  AppCell,
} from "./LandingLegacySections";
export type { PublicStat } from "./LandingLegacySections";
