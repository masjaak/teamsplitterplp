import { describe, expect, it } from "vitest";
import {
  mapWebPushError,
  planPushRetry,
  type PushDeliveryFailure,
} from "./push-error-reason";

// State machine for a per-recipient send failure:
//   states (errorCode):
//     - subscription_expired      (HTTP 404, 410)
//     - push_service_rejected     (HTTP 401, 403)
//     - invalid_subscription      (malformed VAPID/keys)
//     - push_service_unavailable  (HTTP 5xx)
//     - rate_limited              (HTTP 429)
//     - network_error             (no statusCode, fetch failure)
//     - unknown_error             (everything else)
//   transitions: pure derivation from (statusCode, message).
//
// Admins see the readable `reason` Indonesian text; the categorical
// `errorCode` powers segmentation in audit logs and future retry
// strategies. Both must be deterministic — no timestamps, no PII.
describe("mapWebPushError", () => {
  it("classifies 404 as subscription_expired", () => {
    const out: PushDeliveryFailure = mapWebPushError(404, "Not Found");
    expect(out.errorCode).toBe("subscription_expired");
    expect(out.reason).toContain("aktifkan notifikasi ulang");
  });

  it("classifies 410 Gone as subscription_expired", () => {
    expect(mapWebPushError(410, "Gone").errorCode).toBe(
      "subscription_expired",
    );
  });

  it("classifies 403 as push_service_rejected", () => {
    const out = mapWebPushError(403, "Forbidden");
    expect(out.errorCode).toBe("push_service_rejected");
    expect(out.reason).toContain("menolak");
  });

  it("classifies 401 as push_service_rejected", () => {
    expect(mapWebPushError(401, "Unauthorized").errorCode).toBe(
      "push_service_rejected",
    );
  });

  it("classifies 429 as rate_limited", () => {
    const out = mapWebPushError(429, "Too Many Requests");
    expect(out.errorCode).toBe("rate_limited");
    expect(out.reason).toContain("rate limit");
  });

  it("classifies 5xx as push_service_unavailable", () => {
    expect(mapWebPushError(500, "Internal").errorCode).toBe(
      "push_service_unavailable",
    );
    expect(mapWebPushError(503, "Service Unavailable").errorCode).toBe(
      "push_service_unavailable",
    );
  });

  it("classifies missing/zero status as network_error", () => {
    expect(mapWebPushError(0, "fetch failed").errorCode).toBe("network_error");
    expect(mapWebPushError(undefined, "ECONNREFUSED").errorCode).toBe(
      "network_error",
    );
  });

  it("classifies invalid-subscription messages as invalid_subscription", () => {
    expect(
      mapWebPushError(400, "InvalidArgumentError: malformed key").errorCode,
    ).toBe("invalid_subscription");
  });

  it("falls back to unknown_error for unrecognised statuses", () => {
    expect(mapWebPushError(418, "I'm a teapot").errorCode).toBe(
      "unknown_error",
    );
  });

  it("never returns an empty reason string", () => {
    for (const status of [0, 400, 401, 403, 404, 410, 429, 500, 503, 418]) {
      expect(mapWebPushError(status, "x").reason.length).toBeGreaterThan(0);
    }
  });

  it("flags subscription_expired and invalid_subscription as cleanup-worthy", () => {
    expect(mapWebPushError(410, "Gone").shouldRemove).toBe(true);
    expect(mapWebPushError(404, "x").shouldRemove).toBe(true);
    expect(mapWebPushError(400, "InvalidArgumentError").shouldRemove).toBe(
      true,
    );
    // Transient failures should NOT trigger removal.
    expect(mapWebPushError(500, "x").shouldRemove).toBe(false);
    expect(mapWebPushError(429, "x").shouldRemove).toBe(false);
    expect(mapWebPushError(0, "network").shouldRemove).toBe(false);
  });

  it("retries only transient failures with a bounded exponential delay", () => {
    expect(planPushRetry("rate_limited", 1)).toEqual({ retry: true, delayMs: 5_000 });
    expect(planPushRetry("push_service_unavailable", 2)).toEqual({
      retry: true,
      delayMs: 10_000,
    });
    expect(planPushRetry("network_error", 3)).toEqual({ retry: false });
    expect(planPushRetry("subscription_expired", 1)).toEqual({ retry: false });
    expect(planPushRetry("push_service_rejected", 1)).toEqual({ retry: false });
  });

  it("respects a bounded Retry-After value", () => {
    expect(planPushRetry("rate_limited", 1, 30_000)).toEqual({
      retry: true,
      delayMs: 30_000,
    });
    expect(planPushRetry("rate_limited", 1, 600_000)).toEqual({
      retry: true,
      delayMs: 60_000,
    });
  });
});
