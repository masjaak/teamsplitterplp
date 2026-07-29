import { describe, expect, it } from "vitest";
import {
  getDeliveryDisplayName,
  getDeliveryReason,
  groupAnnouncementDeliveries,
  resolveDeliveryDetailState,
} from "./announcement-delivery-display";

// Display rules for the admin "Lihat yg gagal" panel.
//
// Identity priority: memberName → "Unknown member/device" fallback.
// Reason: errorMessage (already Indonesian, from mapWebPushError) →
// status-based fallback. Never fabricate names for legacy rows.
describe("getDeliveryDisplayName", () => {
  it("uses memberName when present", () => {
    expect(getDeliveryDisplayName({ memberName: "DaddyMissWar" })).toBe("DaddyMissWar");
  });
  it("falls back to Unknown member/device when null/empty", () => {
    expect(getDeliveryDisplayName({ memberName: null })).toBe("Unknown member/device");
    expect(getDeliveryDisplayName({ memberName: "  " })).toBe("Unknown member/device");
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

describe("groupAnnouncementDeliveries", () => {
  it("keeps profile and device semantics separate for partial success and no subscription", () => {
    expect(
      groupAnnouncementDeliveries([
        {
          _id: "device-1",
          profileKey: "profile-1",
          memberName: "Multi Device",
          deviceLabel: "Android",
          status: "delivered",
          resultCategory: "sent",
          errorCode: null,
          errorMessage: null,
          retryCount: 0,
          createdAt: 1,
        },
        {
          _id: "device-2",
          profileKey: "profile-1",
          memberName: "Multi Device",
          deviceLabel: "Chrome Desktop",
          status: "failed",
          resultCategory: "temporarily_failed",
          errorCode: "server_error",
          errorMessage: null,
          retryCount: 1,
          createdAt: 2,
        },
        {
          _id: "no-sub",
          profileKey: "profile-2",
          memberName: "Inbox Only",
          deviceLabel: null,
          status: "skipped",
          resultCategory: "no_subscription",
          errorCode: null,
          errorMessage: null,
          retryCount: 0,
          createdAt: 3,
        },
      ]),
    ).toMatchObject([
      {
        profileKey: "profile-1",
        memberName: "Multi Device",
        status: "partial_success",
        activeDeviceCount: 2,
        acceptedCount: 1,
        failedCount: 1,
      },
      {
        profileKey: "profile-2",
        memberName: "Inbox Only",
        status: "no_subscription",
        activeDeviceCount: 0,
        acceptedCount: 0,
        failedCount: 0,
      },
    ]);
  });
});

// Empty/loading-state machine for the detail panel.
//   loading            → query not resolved yet
//   has-rows           → rows exist, render the list
//   legacy             → explicit legacy version and no rows
//   recording-error    → versioned announcement unexpectedly has no rows
//   none               → versioned announcement had no device attempts
describe("resolveDeliveryDetailState", () => {
  it("loading when deliveries not loaded", () => {
    expect(
      resolveDeliveryDetailState({
        deliveriesLoaded: false,
        rowCount: 0,
        failureCount: 1,
        legacyDeliveryDetails: false,
      }).kind,
    ).toBe("loading");
  });
  it("has-rows when rows present", () => {
    expect(
      resolveDeliveryDetailState({
        deliveriesLoaded: true,
        rowCount: 3,
        failureCount: 1,
        legacyDeliveryDetails: false,
      }).kind,
    ).toBe("has-rows");
  });
  it("legacy when no rows but failures counted", () => {
    const s = resolveDeliveryDetailState({
      deliveriesLoaded: true,
      rowCount: 0,
      failureCount: 1,
      legacyDeliveryDetails: true,
    });
    expect(s.kind).toBe("legacy");
    if (s.kind === "legacy") expect(s.message).toMatch(/announcement lama/i);
  });
  it("reports a recording error for a versioned announcement with expected attempts", () => {
    const s = resolveDeliveryDetailState({
      deliveriesLoaded: true,
      rowCount: 0,
      failureCount: 1,
      legacyDeliveryDetails: false,
    });
    expect(s.kind).toBe("recording-error");
    if (s.kind === "recording-error") expect(s.message).toMatch(/kesalahan pencatatan/i);
  });
  it("none when a versioned announcement has no device attempts", () => {
    const s = resolveDeliveryDetailState({
      deliveriesLoaded: true,
      rowCount: 0,
      failureCount: 0,
      legacyDeliveryDetails: false,
    });
    expect(s.kind).toBe("none");
    if (s.kind === "none") expect(s.message).toMatch(/tidak ada/i);
  });
});
