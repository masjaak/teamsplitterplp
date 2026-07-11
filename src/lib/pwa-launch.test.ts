import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { getStandaloneRootLaunchTarget } from "./pwa-launch";

const manifest = JSON.parse(
  readFileSync(new URL("../../public/manifest.webmanifest", import.meta.url), "utf8"),
) as Record<string, unknown>;
const rootRouteSource = readFileSync(new URL("../routes/__root.tsx", import.meta.url), "utf8");
const appLaunchRouteSource = readFileSync(
  new URL("../routes/app-launch.tsx", import.meta.url),
  "utf8",
);
const serviceWorkerSource = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");

describe("PWA manifest contract", () => {
  it("uses the dedicated app-launch route as start_url for new installs", () => {
    expect(manifest.id).toBe("/app");
    expect(manifest.start_url).toBe("/app-launch?source=pwa");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
  });
});

describe("PWA standalone root redirect", () => {
  it("keeps a normal browser visit to root on the public landing", () => {
    expect(
      getStandaloneRootLaunchTarget({
        pathname: "/",
        isStandaloneDisplay: false,
        iosStandalone: false,
      }),
    ).toBeNull();
  });

  it.each([
    { isStandaloneDisplay: true, iosStandalone: false },
    { isStandaloneDisplay: false, iosStandalone: true },
  ])("recovers an existing installed app launched at root", (standaloneState) => {
    expect(getStandaloneRootLaunchTarget({ pathname: "/", ...standaloneState })).toBe(
      "/app-launch?source=pwa",
    );
  });

  it.each([
    "/home",
    "/history",
    "/profile",
    "/room/ABC123",
    "/sign-in",
    "/auth-callback",
    "/app-launch",
  ])("does not intercept the internal or auth deep link %s", (pathname) => {
    expect(
      getStandaloneRootLaunchTarget({
        pathname,
        isStandaloneDisplay: true,
        iosStandalone: false,
      }),
    ).toBeNull();
  });
});

describe("PWA early standalone redirect in HTML shell", () => {
  it("has an inline standalone redirect script before React mounts", () => {
    expect(rootRouteSource).toContain('matchMedia("(display-mode: standalone)")');
    expect(rootRouteSource).toContain("window.navigator.standalone");
    expect(rootRouteSource).toContain("location.replace");
    expect(rootRouteSource).toContain("/app-launch?source=pwa");
  });

  it("does not redirect known internal deep links", () => {
    const scriptStart = rootRouteSource.indexOf('matchMedia("(display-mode: standalone)")');
    const scriptSection = rootRouteSource.slice(scriptStart, scriptStart + 800);
    const skipPaths = [
      "/app-launch",
      "/home",
      "/room",
      "/map",
      "/history",
      "/profile",
      "/sign-in",
      "/sign-up",
      "/auth-callback",
      "/complete-profile",
      "/jadwal",
      "/admin",
    ];
    for (const path of skipPaths) {
      expect(scriptSection).toContain(path);
    }
  });

  it("also keeps the Clerk-gated launch guard for the Clerk-loaded redirect edge case", () => {
    expect(rootRouteSource).toContain("readStandaloneRootLaunchTarget");
    expect(rootRouteSource).toContain("if (!clerkLoaded) return;");
    expect(rootRouteSource).toContain('router.navigate({ to: "/home"');
  });
});

describe("PWA app-launch route", () => {
  it("renders a loading screen and never imports the public landing", () => {
    expect(appLaunchRouteSource).toContain("Sedang menampilkan profil lu...");
    expect(appLaunchRouteSource).toContain("Sebentar ya, pak.");
    expect(appLaunchRouteSource).not.toContain("PublicLanding");
  });

  it("handles signing out", () => {
    expect(appLaunchRouteSource).toContain("/sign-in?redirectTo=/home");
  });

  it("handles verified members", () => {
    expect(appLaunchRouteSource).toContain('to: "/home"');
  });

  it("handles missing profile", () => {
    expect(appLaunchRouteSource).toContain('to: "/complete-profile"');
  });

  it("handles needs-update members", () => {
    expect(appLaunchRouteSource).toContain('to: "/profile"');
  });

  it("uses replace navigation to prevent back navigation", () => {
    expect(appLaunchRouteSource).toContain("location.replace");
  });

  it("provides a retry button on error", () => {
    expect(appLaunchRouteSource).toContain("Coba lagi");
    expect(appLaunchRouteSource).toContain("Profil lu belum berhasil dimuat.");
  });
});

describe("PWA service worker integrity", () => {
  it("preserves the shared service worker push handlers", () => {
    expect(serviceWorkerSource).toContain('self.addEventListener("push"');
    expect(serviceWorkerSource).toContain('self.addEventListener("notificationclick"');
    expect(serviceWorkerSource).toContain('"/manifest.webmanifest"');
  });
});
