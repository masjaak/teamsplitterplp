import { describe, it, expect } from "vitest";
import {
  evaluatePinAttemptRateLimit,
  PIN_RATE_LIMIT_WINDOW_MS,
  PIN_RATE_LIMIT_MAX_FAILS,
} from "./pin_rate_limit";

describe("evaluatePinAttemptRateLimit", () => {
  const NOW = 1_700_000_000_000;

  it("allows when no attempts recorded", () => {
    expect(evaluatePinAttemptRateLimit([], NOW)).toEqual({ allowed: true });
  });

  it("ignores attempts outside the window", () => {
    const old = NOW - PIN_RATE_LIMIT_WINDOW_MS - 1;
    const attempts = Array.from({ length: 100 }, () => ({
      success: false,
      attemptedAt: old,
    }));
    expect(evaluatePinAttemptRateLimit(attempts, NOW)).toEqual({ allowed: true });
  });

  it("ignores successful attempts when counting fails", () => {
    const attempts = Array.from({ length: PIN_RATE_LIMIT_MAX_FAILS + 5 }, () => ({
      success: true,
      attemptedAt: NOW - 60_000,
    }));
    expect(evaluatePinAttemptRateLimit(attempts, NOW)).toEqual({ allowed: true });
  });

  it("allows when fail count is below threshold", () => {
    const attempts = Array.from(
      { length: PIN_RATE_LIMIT_MAX_FAILS - 1 },
      () => ({ success: false, attemptedAt: NOW - 1_000 }),
    );
    expect(evaluatePinAttemptRateLimit(attempts, NOW)).toEqual({ allowed: true });
  });

  it("blocks when fail count is at threshold", () => {
    const attempts = Array.from({ length: PIN_RATE_LIMIT_MAX_FAILS }, () => ({
      success: false,
      attemptedAt: NOW - 60_000,
    }));
    const r = evaluatePinAttemptRateLimit(attempts, NOW);
    expect(r.allowed).toBe(false);
    // retryAfterMs is the time until the OLDEST in-window fail leaves the window
    expect(r.retryAfterMs).toBeGreaterThan(0);
    expect(r.retryAfterMs).toBeLessThanOrEqual(PIN_RATE_LIMIT_WINDOW_MS);
  });

  it("retryAfterMs reflects oldest in-window fail aging out", () => {
    const oldest = NOW - 60_000; // 60s into the window
    const attempts = Array.from({ length: PIN_RATE_LIMIT_MAX_FAILS }, (_, i) => ({
      success: false,
      attemptedAt: oldest + i * 100, // older first
    }));
    const r = evaluatePinAttemptRateLimit(attempts, NOW);
    expect(r.allowed).toBe(false);
    // Window is W ms; oldest entered W-60s ago — it leaves window in 60s
    const expectedRetry = oldest + PIN_RATE_LIMIT_WINDOW_MS - NOW;
    expect(r.retryAfterMs).toBe(expectedRetry);
  });

  it("blocks when fail count exceeds threshold", () => {
    const attempts = Array.from(
      { length: PIN_RATE_LIMIT_MAX_FAILS + 50 },
      () => ({ success: false, attemptedAt: NOW - 1_000 }),
    );
    expect(evaluatePinAttemptRateLimit(attempts, NOW).allowed).toBe(false);
  });

  it("handles unsorted input correctly", () => {
    const attempts = [
      { success: false, attemptedAt: NOW - 10_000 },
      { success: false, attemptedAt: NOW - 200_000 },
      { success: false, attemptedAt: NOW - 50_000 },
      { success: false, attemptedAt: NOW - 5_000 },
    ];
    // Padding to threshold:
    while (attempts.length < PIN_RATE_LIMIT_MAX_FAILS) {
      attempts.push({ success: false, attemptedAt: NOW - 1_000 });
    }
    const r = evaluatePinAttemptRateLimit(attempts, NOW);
    expect(r.allowed).toBe(false);
    // oldest in-window = NOW - 200_000
    expect(r.retryAfterMs).toBe(PIN_RATE_LIMIT_WINDOW_MS - 200_000);
  });

  it("treats a fresh successful attempt as resetting nothing — fails still count", () => {
    // The point of the limiter is to slow a brute-force attacker who
    // happens to discover the PIN — successful attempts shouldn't
    // erase the trail of fails. (This matches the "log all" intent.)
    const attempts: Array<{ success: boolean; attemptedAt: number }> = [];
    for (let i = 0; i < PIN_RATE_LIMIT_MAX_FAILS; i++) {
      attempts.push({ success: false, attemptedAt: NOW - (1000 * (i + 1)) });
    }
    attempts.push({ success: true, attemptedAt: NOW - 100 });
    expect(evaluatePinAttemptRateLimit(attempts, NOW).allowed).toBe(false);
  });
});
