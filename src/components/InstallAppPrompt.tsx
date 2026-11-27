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
import { DeviceMobile, DownloadSimple, Export, X } from "@phosphor-icons/react/ssr";
import { detectInstallPlatform, type InstallPlatform } from "@/lib/pwa-install";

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
    const isStandaloneDisplay = !!w.matchMedia?.("(display-mode: standalone)").matches;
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
      <section className="plp-m-feedback plp-m-feedback--dismissible">
        <button
          type="button"
          onClick={handleDismiss}
          className="plp-m-feedback-close"
          aria-label="Tutup banner install"
        >
          <X size={20} aria-hidden />
        </button>
        <DeviceMobile size={20} aria-hidden />
        <p className="plp-m-feedback-title">Pasang PLP di home screen</p>
        <p className="plp-m-body-secondary">
          Akses cepat tanpa buka browser, plus dapet notif tournament langsung di device. Cuma
          sekali pasang.
        </p>
        <button
          type="button"
          onClick={handleInstall}
          disabled={busy}
          className="plp-m-btn plp-m-btn--secondary"
        >
          <DownloadSimple size={20} aria-hidden />
          {busy ? "Lagi proses…" : platform === "ios" ? "Cara Pasang" : "Pasang Sekarang"}
        </button>
      </section>

      {showIosModal && <IosInstallModal onClose={() => setShowIosModal(false)} />}
    </>
  );
}

function IosInstallModal({ onClose }: { onClose: () => void }) {
  return (
    <>
      <button type="button" className="plp-m-scrim" onClick={onClose} aria-label="Tutup" />
      <div
        className="plp-m-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ios-install-title"
      >
        <div className="plp-m-dialog-head">
          <div className="plp-m-dialog-titles">
            <p className="plp-m-list-meta">Install PWA</p>
            <h2 id="ios-install-title" className="plp-m-section-title">
              Pasang di iPhone
            </h2>
          </div>
          <button type="button" onClick={onClose} className="plp-m-icon-btn" aria-label="Tutup">
            <X size={20} aria-hidden />
          </button>
        </div>
        <ol className="plp-m-steps">
          <Step
            n={1}
            title="Tap tombol Share"
            body={
              <>
                Di Safari, tap tombol{" "}
                <Export size={16} aria-hidden className="inline align-text-bottom" /> Share di
                toolbar bawah.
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
        <p className="plp-m-feedback plp-m-feedback--warning">
          <span>
            <strong>Penting</strong>: Buka aplikasi dari icon home screen biar notif push jalan.
            Notif gak jalan kalau buka via Safari biasa.
          </span>
        </p>
        <button type="button" onClick={onClose} className="plp-m-btn">
          Oke, Paham
        </button>
      </div>
    </>
  );
}

function Step({ n, title, body }: { n: number; title: string; body: React.ReactNode }) {
  return (
    <li className="plp-m-step">
      <span className="plp-m-step-n">{n}</span>
      <div>
        <p className="plp-m-feedback-title">{title}</p>
        <p className="plp-m-body-secondary">{body}</p>
      </div>
    </li>
  );
}
