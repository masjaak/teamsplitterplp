import { describe, expect, it } from "vitest";

import { classifyAdminRuntimeState, type AdminRuntimeFacts } from "./admin-runtime";

describe("classifyAdminRuntimeState", () => {
  it.each([
    [
      "a valid session",
      {
        session: "present",
        access: "valid",
        connection: "connected",
        error: "none",
        hasRendered: true,
      } satisfies AdminRuntimeFacts,
      "valid",
    ],
    [
      "initial access loading",
      {
        session: "present",
        access: "unknown",
        connection: "connected",
        error: "none",
        hasRendered: false,
      } satisfies AdminRuntimeFacts,
      "checking",
    ],
    [
      "access loading after a rendered page",
      {
        session: "present",
        access: "unknown",
        connection: "connected",
        error: "none",
        hasRendered: true,
      } satisfies AdminRuntimeFacts,
      "revalidating",
    ],
    [
      "a reconnecting Convex connection",
      {
        session: "present",
        access: "valid",
        connection: "reconnecting",
        error: "network",
        hasRendered: true,
      } satisfies AdminRuntimeFacts,
      "transient",
    ],
    [
      "an expired Admin session",
      {
        session: "expired",
        access: "invalid",
        connection: "connected",
        error: "session",
        hasRendered: true,
      } satisfies AdminRuntimeFacts,
      "expired",
    ],
    [
      "an unexpected application error",
      {
        session: "present",
        access: "valid",
        connection: "connected",
        error: "unexpected",
        hasRendered: true,
      } satisfies AdminRuntimeFacts,
      "unexpected",
    ],
  ])("returns %s", (_label, input, expected) => {
    expect(classifyAdminRuntimeState(input)).toBe(expected);
  });
});
