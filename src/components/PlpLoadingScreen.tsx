// Branded loading + splash for the PLP app.
//
// TWO different visuals:
//   <PlpSplash>          — APP BOOT: static logo with fade-in + pop
//                          animation. Used once when the SDK is
//                          loading. Looks like a native app launch.
//   <PlpLoadingScreen>   — IN-FLIGHT: coin spinning continuously,
//                          for indeterminate waits like OAuth
//                          callback. The motion signals "still
//                          working" vs splash's one-shot reveal.
//
// Logo asset: tries `/plp-logo.png` first; falls back to
// `/apple-touch-icon-v3.png` if missing.

import { useState } from "react";

export function PlpLoadingScreen({
  title,
  message,
  action,
  surface = "member",
}: {
  title?: string;
  message?: string;
  action?: { label: string; onClick: () => void };
  /** "public": the pre-redesign look, for gates that render on public landing routes. */
  surface?: "member" | "public";
}) {
  if (surface === "public") {
    return (
      <div
        data-plp-loading-screen
        className="fixed inset-0 z-[60] flex items-center justify-center bg-[var(--surface-frame)]"
        role="status"
      >
        <div className="flex flex-col items-center gap-8 px-6 text-center">
          <SpinningCoin size={80} />
          <div>
            <p className="eyebrow">Pak Login Pak</p>
            <h1 className="hero-display-md mt-1">{title ?? "Team Splitter"}</h1>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              {message ?? "Lagi nyiapin akun lu Pak, sebentar ya..."}
            </p>
          </div>
        </div>
        <SpinningCoinKeyframes />
      </div>
    );
  }
  return (
    <div
      data-plp-loading-screen
      className="plp-m-scope plp-m-loading"
      role="status"
      aria-live="polite"
    >
      <div className="plp-m-loading-body">
        <SpinningCoin size={64} />
        <div className="plp-m-intro">
          <p className="plp-m-slide-meta">Pak Login Pak</p>
          <h1 className="plp-m-section-title">{title ?? "Team Splitter"}</h1>
          <p className="plp-m-body-secondary">
            {message ?? "Lagi nyiapin akun lu Pak, sebentar ya..."}
          </p>
        </div>
        {action && (
          <button
            type="button"
            onClick={action.onClick}
            className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
          >
            {action.label}
          </button>
        )}
      </div>
      <SpinningCoinKeyframes />
    </div>
  );
}

/**
 * App boot splash — static logo with fade-in + scale-up pop. Plays
 * ONCE on mount, then holds. Hides when ClerkLoaded fires.
 */
export function PlpSplash() {
  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-5 bg-[var(--surface-frame)] px-6 text-center">
      <RevealLogo size={128} />
      <div data-plp-splash className="plp-splash-text flex flex-col items-center gap-1.5">
        <h1
          className="text-2xl font-black tracking-[-0.02em] uppercase text-[var(--ink)] sm:text-[28px]"
          style={{ lineHeight: 0.95 }}
        >
          Pak Login Pak
        </h1>
        <p className="max-w-[260px] text-[13px] font-medium leading-snug text-[var(--ink-secondary)]">
          Mabar dulu, kantor mah urusan nanti.
        </p>
      </div>
      <SplashKeyframes />
    </div>
  );
}

function SpinningCoin({ size }: { size: number }) {
  const [logoSrc, setLogoSrc] = useState("/plp-logo.png");
  return (
    <div className="plp-coin-wrap" style={{ width: size, height: size }} aria-hidden>
      <img
        src={logoSrc}
        alt=""
        onError={() => setLogoSrc("/apple-touch-icon-v3.png")}
        className="plp-coin block rounded-full object-cover"
        style={{ width: size, height: size }}
        draggable={false}
      />
    </div>
  );
}

function SpinningCoinKeyframes() {
  return (
    <style>{`
      .plp-coin-wrap {
        perspective: 600px;
      }
      @keyframes plp-coin-flip {
        0% { transform: rotateY(0deg); }
        100% { transform: rotateY(360deg); }
      }
      .plp-coin {
        animation: plp-coin-flip 1.6s linear infinite;
        transform-style: preserve-3d;
        backface-visibility: visible;
        will-change: transform;
      }
      @media (prefers-reduced-motion: reduce) {
        .plp-coin { animation: none; }
      }
    `}</style>
  );
}

function RevealLogo({ size }: { size: number }) {
  const [logoSrc, setLogoSrc] = useState("/plp-logo.png");
  return (
    <img
      src={logoSrc}
      alt="Pak Login Pak"
      onError={() => setLogoSrc("/apple-touch-icon-v3.png")}
      className="plp-splash-logo block rounded-full object-cover shadow-2xl"
      style={{ width: size, height: size }}
      draggable={false}
    />
  );
}

function SplashKeyframes() {
  return (
    <style>{`
      @keyframes plp-splash-pop {
        0% {
          opacity: 0;
          transform: scale(0.6);
          filter: blur(6px);
        }
        50% {
          opacity: 1;
          transform: scale(1.08);
          filter: blur(0);
        }
        70% {
          transform: scale(0.98);
        }
        100% {
          opacity: 1;
          transform: scale(1);
          filter: blur(0);
        }
      }
      .plp-splash-logo {
        animation: plp-splash-pop 700ms cubic-bezier(0.34, 1.56, 0.64, 1) both;
      }
      @keyframes plp-splash-fade {
        from { opacity: 0; transform: translateY(6px); }
        to   { opacity: 1; transform: translateY(0); }
      }
      .plp-splash-text {
        animation: plp-splash-fade 600ms ease-out 350ms both;
      }
    `}</style>
  );
}
