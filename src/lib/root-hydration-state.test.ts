import { describe, expect, it } from "vitest";
import { getRootHydrationPhase } from "./root-hydration-state";

describe("root hydration state", () => {
  it("keeps a member route neutral until after the first client render", () => {
    expect(
      getRootHydrationPhase({
        clientMounted: false,
        clerkLoaded: true,
        canRenderWithoutAuth: false,
        canRenderBeforeMount: false,
      }),
    ).toBe("neutral");
  });

  it("keeps a direct SPA-fallback route neutral until its first client mount", () => {
    expect(
      getRootHydrationPhase({
        clientMounted: false,
        clerkLoaded: false,
        canRenderWithoutAuth: true,
        canRenderBeforeMount: false,
      }),
    ).toBe("neutral");
    expect(
      getRootHydrationPhase({
        clientMounted: true,
        clerkLoaded: false,
        canRenderWithoutAuth: true,
        canRenderBeforeMount: false,
      }),
    ).toBe("public");
  });

  it("allows the prerendered root route to render before client mount", () => {
    expect(
      getRootHydrationPhase({
        clientMounted: false,
        clerkLoaded: false,
        canRenderWithoutAuth: true,
        canRenderBeforeMount: true,
      }),
    ).toBe("public");
  });

  it("enters the auth branch only after mount and Clerk resolution", () => {
    expect(
      getRootHydrationPhase({
        clientMounted: true,
        clerkLoaded: true,
        canRenderWithoutAuth: false,
        canRenderBeforeMount: false,
      }),
    ).toBe("auth-ready");
  });
});
