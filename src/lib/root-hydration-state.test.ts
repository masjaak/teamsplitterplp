import { describe, expect, it } from "vitest";
import { getRootHydrationPhase } from "./root-hydration-state";

describe("root hydration state", () => {
  it("keeps a member route neutral until after the first client render", () => {
    expect(
      getRootHydrationPhase({ clientMounted: false, clerkLoaded: true, canRenderWithoutAuth: false }),
    ).toBe("neutral");
  });

  it("keeps public and admin routes neutral for the shared shell render", () => {
    expect(
      getRootHydrationPhase({ clientMounted: false, clerkLoaded: false, canRenderWithoutAuth: true }),
    ).toBe("neutral");
  });

  it("renders public and admin routes after mount without waiting for Clerk", () => {
    expect(
      getRootHydrationPhase({ clientMounted: true, clerkLoaded: false, canRenderWithoutAuth: true }),
    ).toBe("public");
  });

  it("enters the auth branch only after mount and Clerk resolution", () => {
    expect(
      getRootHydrationPhase({ clientMounted: true, clerkLoaded: true, canRenderWithoutAuth: false }),
    ).toBe("auth-ready");
  });
});
