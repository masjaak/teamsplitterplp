import { describe, expect, it } from "vitest";
import {
  getDeliveryDisplayName,
  getDeliveryReason,
  resolveDeliveryDetailState,
} from "./announcement-delivery-display";

// Display rules for the admin "Lihat yg gagal" panel.
//
// Identity priority: memberName → "Unknown member/device" fallback.
// Reason: errorMessage (already Indonesian, from mapWebPushError) →
// status-based fallback. Never fabricate names for legacy rows.
describe("getDeliveryDisplayName", () => {
  it("uses memberName when present", () => {
    expect(getDeliveryDisplayName({ memberName: "DaddyMissWar" })).toBe(
      "DaddyMissWar",
    );
  });
  it("falls back to Unknown member/device when null/empty", () => {
    expect(getDeliveryDisplayName({ memberName: null })).toBe(
      "Unknown member/device",
    );
    expect(getDeliveryDisplayName({ memberName: "  " })).toBe(
      "Unknown member/device",
    );
    expect(getDeliveryDisplayName({})).toBe("Unknown member/device");
  });
});

describe("getDeliveryReason", () => {
  it("uses errorMessage verbatim when present (already Indonesian)", () => {
    expect(
      getDeliveryReason({
        status: "failed",
        errorMessage: "Subscription expired — member perlu aktifkan notifikasi ulang.",
      }),
    ).toBe("Subscription expired — member perlu aktifkan notifikasi ulang.");
  });
  it("shows 'Terkirim' for delivered with no message", () => {
    expect(getDeliveryReason({ status: "delivered" })).toBe("Terkirim");
  });
  it("explains skipped", () => {
    expect(getDeliveryReason({ status: "skipped" })).toMatch(/dilewati/i);
  });
  it("generic fallback for failed with no message", () => {
    expect(getDeliveryReason({ status: "failed" })).toMatch(/tidak dikenal/i);
  });
});

// Empty/loading-state machine for the detail panel.
//   loading            → query not resolved yet
//   has-rows           → rows exist, render the list
//   legacy             → 0 rows BUT failureCount>0 → sent before logging
//                        existed; show a legacy explainer (don't imply a bug)
//   none               → 0 rows AND no failures → nobody failed
describe("resolveDeliveryDetailState", () => {
  it("loading when deliveries not loaded", () => {
    expect(
      resolveDeliveryDetailState({
        deliveriesLoaded: false,
        rowCount: 0,
        failureCount: 1,
      }).kind,
    ).toBe("loading");
  });
  it("has-rows when rows present", () => {
    expect(
      resolveDeliveryDetailState({
        deliveriesLoaded: true,
        rowCount: 3,
        failureCount: 1,
      }).kind,
    ).toBe("has-rows");
  });
  it("legacy when no rows but failures counted", () => {
    const s = resolveDeliveryDetailState({
      deliveriesLoaded: true,
      rowCount: 0,
      failureCount: 1,
    });
    expect(s.kind).toBe("legacy");
    if (s.kind === "legacy") expect(s.message).toMatch(/announcement lama/i);
  });
  it("none when no rows and no failures", () => {
    const s = resolveDeliveryDetailState({
      deliveriesLoaded: true,
      rowCount: 0,
      failureCount: 0,
    });
    expect(s.kind).toBe("none");
    if (s.kind === "none") expect(s.message).toMatch(/tidak ada/i);
  });
});
