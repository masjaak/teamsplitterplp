// Branded loading + splash for the PLP app.
//   <PlpSplash>          — APP BOOT: original logo centred on PLP yellow, matching the manifest
//                          background_color so the native PWA splash hands over without a flash.
//                          No text, no animation, no minimum duration (MEMBER-PERF-001).
//   <PlpLoadingScreen>   — IN-FLIGHT (auth callback, app launch, profile): small logo, three
//                          calm CSS dots, "Sebentar, Pak." plus the caller's context line.
//                          surface="public" keeps the landing gate's pre-redesign look.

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
        <img src="/plp-logo.png" alt="" width={48} height={48} className="plp-m-loading-logo" />
        <span className="plp-m-loading-dots" aria-hidden>
          <span />
          <span />
          <span />
        </span>
        <div className="plp-m-loading-copy">
          <p className="plp-m-subheading">{title ?? "Sebentar, Pak."}</p>
          {message ? <p className="plp-m-body-secondary">{message}</p> : null}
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
    </div>
  );
}

export function PlpSplash() {
  return (
    <div
      data-plp-splash
      className="plp-m-scope plp-m-splash"
      role="status"
      aria-label="Pak Login Pak"
    >
      <img src="/plp-logo.png" alt="" width={112} height={112} />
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
        onError={() => setLogoSrc("/apple-touch-icon-v4.png")}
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
