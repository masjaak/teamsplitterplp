// Branded loading state shown during Clerk's OAuth SSO callback so users
// see "Pak Login Pak" instead of an empty white card with a tiny spinner.
//
// Visual: round PLP logo spinning like a coin (3D rotateY) — animation
// is pure CSS so no extra deps + smooth on mobile.
//
// Logo asset: tries `/plp-logo.png` first (drop your round-cropped logo
// there to override) and falls back to the existing
// `/apple-touch-icon.png` (PLP monogram square — also rounded via
// border-radius so it still looks like a coin).
//
// The Clerk <SignIn /> / <SignUp /> still mounts behind this overlay —
// it's the component that actually processes the OAuth response. We
// just paint our own UI on top so the user-perceived loading feels on-
// brand and predictable. Once Clerk completes the handshake, the auth
// gate flips to "signed-in" and the overlay disappears.

import { useState } from "react";

export function PlpLoadingScreen({ message }: { message?: string }) {
  // Try /plp-logo.png; fall back to apple-touch-icon if 404.
  const [logoSrc, setLogoSrc] = useState("/plp-logo.png");
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[var(--surface-frame)]">
      <div className="flex flex-col items-center gap-8 px-6 text-center">
        {/* Spinning coin */}
        <div className="plp-coin-wrap" aria-hidden>
          <img
            src={logoSrc}
            alt=""
            onError={() => setLogoSrc("/apple-touch-icon.png")}
            className="plp-coin block h-20 w-20 rounded-full object-cover shadow-lg"
            draggable={false}
          />
        </div>

        <div>
          <p className="eyebrow">Pak Login Pak</p>
          <h1 className="hero-display-md mt-1">Team Splitter</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            {message ?? "Lagi nyiapin akun lu Pak, sebentar ya..."}
          </p>
        </div>
      </div>

      {/* Inline keyframes — single-use, no need for global stylesheet */}
      <style>{`
        .plp-coin-wrap {
          perspective: 600px;
        }
        @keyframes plp-coin-flip {
          0% {
            transform: rotateY(0deg);
          }
          100% {
            transform: rotateY(360deg);
          }
        }
        .plp-coin {
          animation: plp-coin-flip 1.6s linear infinite;
          transform-style: preserve-3d;
          backface-visibility: visible;
          will-change: transform;
        }
      `}</style>
    </div>
  );
}
