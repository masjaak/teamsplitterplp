import { describe, expect, it } from "vitest";
import { Buffer } from "node:buffer";
import { getRootResourceHints, getRouteSmokeModeMeta } from "./root-resource-hints";

function testPublishableKey(mode: "test" | "live", host: string) {
  return `pk_${mode}_${Buffer.from(`${host}$`).toString("base64url")}`;
}

describe("root resource hints", () => {
  it("keeps the established production hints outside offline route smoke", () => {
    expect(
      getRootResourceHints({
        routeSmokeMode: undefined,
        convexUrl: "https://mellow-ermine-742.convex.cloud",
        clerkPublishableKey: testPublishableKey("live", "clerk.pakloginpak.web.id"),
      }),
    ).toEqual([
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "preconnect", href: "https://clerk.pakloginpak.web.id" },
      { rel: "dns-prefetch", href: "https://mellow-ermine-742.convex.cloud" },
    ]);
  });

  it("omits external service hints in offline fixture mode", () => {
    expect(
      getRootResourceHints({
        routeSmokeMode: "offline-fixture",
        convexUrl: "https://mellow-ermine-742.convex.cloud",
        clerkPublishableKey: testPublishableKey("live", "clerk.pakloginpak.web.id"),
      }),
    ).toEqual([]);
  });

  it("identifies the offline fixture mode in the rendered document", () => {
    expect(getRouteSmokeModeMeta("offline-fixture")).toEqual([
      { name: "plp-route-smoke-mode", content: "offline-fixture" },
    ]);
    expect(getRouteSmokeModeMeta("backend-e2e")).toEqual([
      { name: "plp-route-smoke-mode", content: "backend-e2e" },
    ]);
    expect(getRouteSmokeModeMeta(undefined)).toEqual([]);
  });

  it("selects only the verified development Clerk and Convex hosts in backend E2E mode", () => {
    expect(
      getRootResourceHints({
        routeSmokeMode: "backend-e2e",
        convexUrl: "https://formal-peccary-255.convex.cloud",
        clerkPublishableKey: testPublishableKey("test", "renewing-colt-76.clerk.accounts.dev"),
      }),
    ).toEqual([
      { rel: "preconnect", href: "https://renewing-colt-76.clerk.accounts.dev" },
      { rel: "dns-prefetch", href: "https://formal-peccary-255.convex.cloud" },
    ]);
  });

  it("does not preconnect to arbitrary configured service hosts", () => {
    expect(
      getRootResourceHints({
        routeSmokeMode: "backend-e2e",
        convexUrl: "https://attacker.example.test",
        clerkPublishableKey: testPublishableKey("test", "attacker.example.test"),
      }),
    ).toEqual([]);
  });

  it("rejects a production Clerk key in backend E2E mode", () => {
    expect(
      getRootResourceHints({
        routeSmokeMode: "backend-e2e",
        convexUrl: "https://formal-peccary-255.convex.cloud",
        clerkPublishableKey: testPublishableKey("live", "clerk.pakloginpak.web.id"),
      }),
    ).toEqual([{ rel: "dns-prefetch", href: "https://formal-peccary-255.convex.cloud" }]);
  });
});
