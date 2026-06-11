// Branded loading state shown during Clerk's OAuth SSO callback so users
// see "Pak Login Pak" instead of an empty white card with a tiny spinner.
//
// Two variants:
//   <PlpLoadingScreen>          — full card with eyebrow, title, subtitle
//   <PlpSplash variant="boot">  — minimal: just the coin spinning, used
//                                 as initial app boot splash
//
// Visual: round PLP logo spinning like a coin (3D rotateY) — animation
// is pure CSS so no extra deps + smooth on mobile.
//
// Logo asset: tries `/plp-logo.png` first; falls back to
// `/apple-touch-icon.png`.

import { useState } from "react";

export function PlpLoadingScreen({ message }: { message?: string }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[var(--surface-frame)]">
      <div className="flex flex-col items-center gap-8 px-6 text-center">
        <PlpCoin size={80} />

        <div>
          <p className="eyebrow">Pak Login Pak</p>
          <h1 className="hero-display-md mt-1">Team Splitter</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            {message ?? "Lagi nyiapin akun lu Pak, sebentar ya..."}
          </p>
        </div>
      </div>
      <PlpCoinKeyframes />
    </div>
  );
}

/**
 * Minimal splash — only the coin, no chrome. Used as PWA launch
 * splash so the first-paint feel is fast + recognizable.
 */
export function PlpSplash() {
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[var(--surface-frame)]">
      <PlpCoin size={120} />
      <PlpCoinKeyframes />
    </div>
  );
}

function PlpCoin({ size }: { size: number }) {
  const [logoSrc, setLogoSrc] = useState("/plp-logo.png");
  return (
    <div
      className="plp-coin-wrap"
      style={{ width: size, height: size }}
      aria-hidden
    >
      <img
        src={logoSrc}
        alt=""
        onError={() => setLogoSrc("/apple-touch-icon.png")}
        className="plp-coin block rounded-full object-cover shadow-lg"
        style={{ width: size, height: size }}
        draggable={false}
      />
    </div>
  );
}

function PlpCoinKeyframes() {
  // Single keyframe block; safe to render multiple times — browser
  // de-dupes identical rules.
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
    `}</style>
  );
}
