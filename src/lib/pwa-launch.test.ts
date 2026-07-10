import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { getStandaloneRootLaunchTarget } from "./pwa-launch";

const manifest = JSON.parse(
  readFileSync(new URL("../../public/manifest.webmanifest", import.meta.url), "utf8"),
) as Record<string, unknown>;
const rootRouteSource = readFileSync(new URL("../routes/__root.tsx", import.meta.url), "utf8");
const serviceWorkerSource = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");

describe("PWA launch contract", () => {
  it("launches new installations into the internal app scope", () => {
    expect(manifest.id).toBe("/home");
    expect(manifest.start_url).toBe("/home?source=pwa");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
  });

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
    expect(
      getStandaloneRootLaunchTarget({ pathname: "/", ...standaloneState }),
    ).toBe("/home?source=pwa");
  });

  it.each(["/home", "/history", "/profile", "/room/ABC123", "/sign-in", "/auth-callback"])(
    "does not intercept the internal or auth deep link %s",
    (pathname) => {
      expect(
        getStandaloneRootLaunchTarget({
          pathname,
          isStandaloneDisplay: true,
          iosStandalone: false,
        }),
      ).toBeNull();
    },
  );

  it("wires the launch guard once in the root route and waits for Clerk", () => {
    expect(rootRouteSource).toContain("readStandaloneRootLaunchTarget");
    expect(rootRouteSource).toContain("if (!clerkLoaded) return;");
    expect(rootRouteSource).toContain('router.navigate({ to: "/home"');
  });

  it("preserves the shared service worker push handlers", () => {
    expect(serviceWorkerSource).toContain('self.addEventListener("push"');
    expect(serviceWorkerSource).toContain('self.addEventListener("notificationclick"');
    expect(serviceWorkerSource).toContain('"/manifest.webmanifest"');
  });
});
