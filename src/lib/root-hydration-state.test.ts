import { describe, expect, it } from "vitest";
import { getRootBootState, getRootHydrationPhase } from "./root-hydration-state";

const BASE_BOOT_INPUT = {
  clientMounted: true,
  clerkLoaded: false,
  clerkFailed: false,
  bootHoldElapsed: false,
  slowElapsed: false,
  terminalElapsed: false,
};

describe("root hydration state", () => {
  it("keeps a member route neutral until after the first client render", () => {
    expect(
      getRootHydrationPhase({
        clientMounted: false,
        clerkLoaded: true,
        canRenderWithoutAuth: false,
      }),
    ).toBe("neutral");
  });

  it("keeps app-launch neutral for both the server and first client tree", () => {
    const appLaunchInput = { clerkLoaded: false, canRenderWithoutAuth: true };

    expect(getRootHydrationPhase({ ...appLaunchInput, clientMounted: false })).toBe("neutral");
    expect(getRootHydrationPhase({ ...appLaunchInput, clientMounted: true })).toBe("public");
  });

  it("keeps public and admin routes neutral for the shared shell render", () => {
    expect(
      getRootHydrationPhase({
        clientMounted: false,
        clerkLoaded: false,
        canRenderWithoutAuth: true,
      }),
    ).toBe("neutral");
  });

  it("renders public and admin routes after mount without waiting for Clerk", () => {
    expect(
      getRootHydrationPhase({
        clientMounted: true,
        clerkLoaded: false,
        canRenderWithoutAuth: true,
      }),
    ).toBe("public");
  });

  it("enters the auth branch only after mount and Clerk resolution", () => {
    expect(
      getRootHydrationPhase({
        clientMounted: true,
        clerkLoaded: true,
        canRenderWithoutAuth: false,
      }),
    ).toBe("auth-ready");
  });
});

describe("root Clerk boot state", () => {
  // Priority table: explicit failure > hydration-safe splash > ready > timeout > slow > loading.
  it.each([
    ["server initial render", { clientMounted: false }, "initial_splash"],
    ["first client render", { clientMounted: false, clerkLoaded: true }, "initial_splash"],
    ["unresolved during initial hold", {}, "initial_splash"],
    ["unresolved after initial hold", { bootHoldElapsed: true }, "clerk_loading"],
    ["unresolved after slow threshold", { bootHoldElapsed: true, slowElapsed: true }, "clerk_slow"],
    [
      "unresolved after terminal threshold",
      { bootHoldElapsed: true, slowElapsed: true, terminalElapsed: true },
      "clerk_error",
    ],
    ["explicit Clerk failure", { clerkFailed: true }, "clerk_error"],
    // MEMBER-PERF-001: a loaded Clerk never waits out the cosmetic splash hold.
    ["resolved Clerk during initial hold", { clerkLoaded: true }, "auth_ready"],
    [
      "resolved Clerk after initial hold",
      { bootHoldElapsed: true, clerkLoaded: true },
      "auth_ready",
    ],
    [
      "resolved Clerk wins a stale timeout",
      { bootHoldElapsed: true, clerkLoaded: true, terminalElapsed: true },
      "auth_ready",
    ],
  ] as const)("returns one visible state for %s", (_name, input, expected) => {
    expect(getRootBootState({ ...BASE_BOOT_INPUT, ...input })).toBe(expected);
  });

  it("returns exactly one visible state for every boolean input combination", () => {
    const visibleStates = new Set([
      "initial_splash",
      "clerk_loading",
      "clerk_slow",
      "clerk_error",
      "auth_ready",
    ]);

    for (let bits = 0; bits < 64; bits += 1) {
      const state = getRootBootState({
        clientMounted: Boolean(bits & 1),
        clerkLoaded: Boolean(bits & 2),
        clerkFailed: Boolean(bits & 4),
        bootHoldElapsed: Boolean(bits & 8),
        slowElapsed: Boolean(bits & 16),
        terminalElapsed: Boolean(bits & 32),
      });
      expect(visibleStates.has(state)).toBe(true);
    }
  });
});

describe("SPA shell hydration path", () => {
  it("hydrates the Vercel /_shell.html document with the masked /spa-shell path, then the real path", async () => {
    const { getRootRenderPath } = await import("./root-hydration-state");
    expect(
      getRootRenderPath({ pathname: "/admin", clientMounted: false, shellDocument: true }),
    ).toBe("/spa-shell");
    expect(
      getRootRenderPath({ pathname: "/admin", clientMounted: true, shellDocument: true }),
    ).toBe("/admin");
    // Real SSR (dev server, prerendered "/") already rendered the actual path.
    expect(
      getRootRenderPath({ pathname: "/admin", clientMounted: false, shellDocument: false }),
    ).toBe("/admin");
  });
});
