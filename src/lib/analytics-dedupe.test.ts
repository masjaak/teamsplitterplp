import { describe, expect, it } from "vitest";
import {
  buildAnalyticsEventId,
  claimAnalyticsEvent,
  getAnalyticsSessionId,
} from "./analytics-dedupe";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

describe("analytics session dedupe", () => {
  it("reuses an anonymous session id without a member identity", () => {
    const storage = memoryStorage();
    const sessionId = getAnalyticsSessionId(storage);
    expect(sessionId).toBeTruthy();
    expect(getAnalyticsSessionId(storage)).toBe(sessionId);
  });

  it("builds a stable event id for one event, path, and session", () => {
    const input = { eventType: "landing_view", path: "/", sessionId: "anon-1" } as const;
    expect(buildAnalyticsEventId(input)).toBe(buildAnalyticsEventId(input));
    expect(buildAnalyticsEventId(input)).not.toBe(
      buildAnalyticsEventId({ ...input, path: "/about" }),
    );
  });

  it("claims an event once even across Strict Mode effect replays", () => {
    const storage = memoryStorage();
    expect(claimAnalyticsEvent(storage, "landing:one")).toBe(true);
    expect(claimAnalyticsEvent(storage, "landing:one")).toBe(false);
  });

  it("fails closed when session storage is unavailable", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(claimAnalyticsEvent(broken, "landing:one")).toBe(false);
  });
});
