import { describe, expect, it } from "vitest";
import { getVapidKeyVersion } from "./vapid-key-version";

describe("VAPID key version", () => {
  it("is deterministic, safe, and changes with the public key", () => {
    const first = getVapidKeyVersion("public-key-one");
    expect(first).toMatch(/^vapid:[A-Za-z0-9_-]{12}$/);
    expect(first).toBe(getVapidKeyVersion("public-key-one"));
    expect(first).not.toBe(getVapidKeyVersion("public-key-two"));
    expect(first).not.toContain("public-key-one");
  });
});
