// PWA install prompt — adaptive UX:
//
//   - Android (Chrome/Samsung/Edge): captures `beforeinstallprompt`
//     and exposes a 1-tap install button. Browser shows native modal.
//
//   - iOS Safari: Apple doesn't allow programmatic install — we show
//     a custom modal with screenshots / instructions for "Tap Share
//     → Add to Home Screen".
//
//   - Desktop Chrome/Edge: same as Android via `beforeinstallprompt`.
//
//   - Already-installed (display-mode standalone): hidden.
//
// Dismiss persists 30 days in localStorage so the banner doesn't
// nag every visit.

import { useEffect, useRef, useState } from "react";
import { Download, Share2, Smartphone, X } from "lucide-react";
import {
  detectInstallPlatform,
  type InstallPlatform,
} from "@/lib/pwa-install";

const DISMISS_KEY = "plp-install-banner-dismissed-at";
const DISMISS_TTL_MS = 30 * 24 * 60 * 60 * 1000;

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function readDismissedAt(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DISMISS_KEY);
    if (!raw) return null;
    const ms = Number(raw);
    return Number.isFinite(ms) ? ms : null;
  } catch {
    return null;
  }
}

function writeDismissedAt(ms: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DISMISS_KEY, String(ms));
  } catch {
    // best-effort
  }
}

export function InstallAppPrompt() {
  const [platform, setPlatform] = useState<InstallPlatform>("other");
  const [dismissed, setDismissed] = useState(true);
  const [showIosModal, setShowIosModal] = useState(false);
  const deferredPrompt = useRef<BeforeInstallPromptEvent | null>(null);
  const [busy, setBusy] = useState(false);

  // Detect platform + dismissal once on mount.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const w = window as unknown as {
      matchMedia?: (q: string) => { matches: boolean };
    };
    const isStandaloneDisplay =
      !!w.matchMedia?.("(display-mode: standalone)").matches;
    const nav = navigator as unknown as { standalone?: boolean };
    const p = detectInstallPlatform({
      userAgent: navigator.userAgent ?? "",
      isStandaloneDisplay,
      iosStandalone: nav.standalone === true,
    });
    setPlatform(p);

    const dismissedAt = readDismissedAt();
    if (!dismissedAt || Date.now() - dismissedAt > DISMISS_TTL_MS) {
      setDismissed(false);
    }
  }, []);

  // Capture beforeinstallprompt for Android/Desktop.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handler = (e: Event) => {
      e.preventDefault();
      deferredPrompt.current = e as BeforeInstallPromptEvent;
    };
    window.addEventListener("beforeinstallprompt", handler);
    // Listen for appinstalled to auto-dismiss.
    const installedHandler = () => {
      writeDismissedAt(Date.now());
      setDismissed(true);
    };
    window.addEventListener("appinstalled", installedHandler);
    return () => {
      window.removeEventListener("beforeinstallprompt", handler);
      window.removeEventListener("appinstalled", installedHandler);
    };
  }, []);

  if (platform === "installed") return null;
  if (platform === "other") return null;
  if (dismissed) return null;

  const handleInstall = async () => {
    if (platform === "ios") {
      setShowIosModal(true);
      return;
    }
    // Android / Desktop — show native prompt.
    if (!deferredPrompt.current) {
      // Browser hasn't fired beforeinstallprompt yet — fall back to
      // showing iOS-style instructions.
      setShowIosModal(true);
      return;
    }
    setBusy(true);
    try {
      await deferredPrompt.current.prompt();
      const choice = await deferredPrompt.current.userChoice;
      if (choice.outcome === "accepted") {
        writeDismissedAt(Date.now());
        setDismissed(true);
      }
      deferredPrompt.current = null;
    } catch {
      // User cancelled or browser issue — keep banner visible.
    } finally {
      setBusy(false);
    }
  };

  const handleDismiss = () => {
    writeDismissedAt(Date.now());
    setDismissed(true);
  };

  return (
    <>
      <section className="relative overflow-hidden rounded-2xl border border-[var(--ink)]/15 bg-gradient-to-br from-[var(--ink)] to-[var(--ink)]/85 p-4 text-[var(--surface)] shadow-md">
        <button
          type="button"
          onClick={handleDismiss}
          className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          aria-label="Tutup banner install"
        >
          <X className="h-4 w-4" />
        </button>
        <div className="flex items-start gap-3 pr-6">
          <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
            <Smartphone className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold">Pasang PLP di home screen</p>
            <p className="mt-1 text-xs text-white/80">
              Akses cepat tanpa buka browser, plus dapet notif tournament
              langsung di device. Cuma sekali pasang.
            </p>
            <button
              type="button"
              onClick={handleInstall}
              disabled={busy}
              className="mt-3 inline-flex items-center gap-2 rounded-full bg-[var(--surface)] px-4 py-2 text-xs font-bold text-[var(--ink)] shadow transition-transform hover:scale-105 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              {busy
                ? "Lagi proses…"
                : platform === "ios"
                  ? "Cara Pasang"
                  : "Pasang Sekarang"}
            </button>
          </div>
        </div>
      </section>

      {showIosModal && (
        <IosInstallModal onClose={() => setShowIosModal(false)} />
      )}
    </>
  );
}

function IosInstallModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-4 sm:items-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[var(--surface)] p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="eyebrow">Install PWA</p>
            <h2 className="hero-display-md mt-1">Pasang di iPhone</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-frame)]"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <ol className="mt-5 space-y-4">
          <Step
            n={1}
            title="Tap tombol Share"
            body={
              <>
                Di Safari, tap tombol{" "}
                <Share2 className="inline h-4 w-4 align-text-bottom" /> Share
                di toolbar bawah.
              </>
            }
          />
          <Step
            n={2}
            title="Scroll ke 'Add to Home Screen'"
            body="Geser daftar opsi sampe ketemu pilihan tambah ke home screen, terus tap."
          />
          <Step
            n={3}
            title="Tap 'Add'"
            body="Konfirmasi nama (default: PLP). Icon Pak Login Pak bakal muncul di home screen lu."
          />
        </ol>
        <p className="mt-5 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
          <strong>Penting</strong>: Buka aplikasi dari icon home screen biar
          notif push jalan. Notif gak jalan kalau buka via Safari biasa.
        </p>
        <button
          type="button"
          onClick={onClose}
          className="soft-button-primary mt-4 w-full"
        >
          Oke, Paham
        </button>
      </div>
    </div>
  );
}

function Step({
  n,
  title,
  body,
}: {
  n: number;
  title: string;
  body: React.ReactNode;
}) {
  return (
    <li className="flex items-start gap-3">
      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--ink)] text-xs font-bold text-[var(--surface)]">
        {n}
      </span>
      <div>
        <p className="text-sm font-bold text-[var(--ink)]">{title}</p>
        <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">{body}</p>
      </div>
    </li>
  );
}
