// PWA install — platform detection (pure).
//
// Returns the install platform the current device supports so the
// banner can render the right UX:
//   - "android"   → custom button driving `beforeinstallprompt`
//   - "ios"       → instructions modal (Share → Add to Home Screen)
//   - "desktop"   → custom button (Chrome/Edge desktop)
//   - "installed" → app already running as standalone PWA, hide
//   - "other"     → unsupported (Firefox iOS, in-app webview, etc)
//
// Detection input is the full UA string + standalone state. Pure —
// callers pass the raw values from `navigator.userAgent` and the
// browser standalone flags so tests are deterministic.

export type InstallPlatform =
  | "android"
  | "ios"
  | "desktop"
  | "installed"
  | "other";

export type DetectInput = {
  userAgent: string;
  /** True if `display-mode: standalone` matches the document. */
  isStandaloneDisplay: boolean;
  /** iOS Safari sets `navigator.standalone = true` when launched from
   *  the home screen. Pass that value directly so tests don't need to
   *  mock the global. */
  iosStandalone: boolean;
};

export function detectInstallPlatform(input: DetectInput): InstallPlatform {
  // Already running as PWA → hide the install prompt entirely.
  if (input.isStandaloneDisplay) return "installed";
  if (input.iosStandalone) return "installed";

  const ua = input.userAgent;
  if (!ua) return "other";

  // iOS Safari only — Chrome/Firefox on iOS use Safari's WebKit but
  // don't expose the install pathway.
  const isIosDevice = /iPad|iPhone|iPod/.test(ua);
  if (isIosDevice) {
    const isStandaloneCapableBrowser =
      /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|GSA/.test(ua);
    return isStandaloneCapableBrowser ? "ios" : "other";
  }

  // Android — Chrome, Samsung Internet, Edge Android all support
  // `beforeinstallprompt`.
  if (/Android/.test(ua)) {
    if (/Chrome|SamsungBrowser|EdgA/.test(ua)) return "android";
    return "other";
  }

  // Desktop — Chrome / Edge support PWA install. Firefox doesn't
  // (deprecated in 2020). Safari on Mac doesn't support PWA install.
  if (/Chrome\/|Edg\//.test(ua) && !/Mobile/.test(ua)) {
    if (/Safari\/|Chromium\//.test(ua)) return "desktop";
  }

  return "other";
}

/**
 * Browser-only convenience reading the live values. Use in component
 * effects; pure helper above is preferred for testing.
 */
export function readInstallPlatformFromBrowser(): InstallPlatform {
  if (typeof globalThis.window === "undefined") return "other";
  const w = window as unknown as {
    matchMedia?: (q: string) => { matches: boolean };
  };
  const isStandaloneDisplay = !!w.matchMedia?.("(display-mode: standalone)").matches;
  const nav = navigator as unknown as { standalone?: boolean };
  return detectInstallPlatform({
    userAgent: navigator.userAgent ?? "",
    isStandaloneDisplay,
    iosStandalone: nav.standalone === true,
  });
}
