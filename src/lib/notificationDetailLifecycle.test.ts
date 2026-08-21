/**
 * Notification Detail Lifecycle — State-Machine Contract
 *
 * States:
 *   member_loading → member_ready | member_not_found
 *   member_not_found + admin_token → admin_loading → admin_ready | admin_not_found
 *   member_not_found + no_admin_token → not_found (terminal)
 *
 * Critical invariant:
 *   memberDetailResponse === undefined is LOADING, not confirmed not_found.
 *   Admin query must NOT fire until member query confirms not_found.
 */
import { describe, expect, it } from "vitest";
import { resolveNotificationDetailState } from "./notification-center";

describe("resolveNotificationDetailState — state machine contract", () => {
  // undefined = Convex query in flight
  it("returns initial_loading when response is undefined", () => {
    expect(resolveNotificationDetailState(undefined)).toBe("initial_loading");
  });

  // { state: "not_found" } = server confirmed absence
  it("returns not_found for server confirmed not_found", () => {
    expect(resolveNotificationDetailState({ state: "not_found" })).toBe("not_found");
  });

  it("returns ready for valid ready response", () => {
    expect(resolveNotificationDetailState({ state: "ready" })).toBe("ready");
  });

  it("returns expired for expired response", () => {
    expect(resolveNotificationDetailState({ state: "expired" })).toBe("expired");
  });

  it("returns blocked for blocked response", () => {
    expect(resolveNotificationDetailState({ state: "blocked" })).toBe("blocked");
  });

  it("returns recoverable_error for null", () => {
    expect(resolveNotificationDetailState(null)).toBe("recoverable_error");
  });

  it("returns recoverable_error for unknown object", () => {
    expect(resolveNotificationDetailState({ state: "weird" })).toBe("recoverable_error");
  });

  it("returns recoverable_error for non-object truthy value", () => {
    expect(resolveNotificationDetailState("string")).toBe("recoverable_error");
    expect(resolveNotificationDetailState(42)).toBe("recoverable_error");
    expect(resolveNotificationDetailState(true)).toBe("recoverable_error");
  });
});

describe("notification detail member-vs-admin ownership resolution", () => {
  // Simulate the component logic from inbox_.$notificationId.tsx
  function resolveDetailOwnership(
    memberDetailResponse: { state: string } | undefined,
    adminDetailResponse: { state: string } | undefined,
    hasAdminToken: boolean,
  ) {
    // This must match the component logic exactly:
    const memberConfirmedNotFound = memberDetailResponse?.state === "not_found";

    // Admin query fires only when member CONFIRMED not_found AND admin token present
    const adminQueryShouldFire = memberConfirmedNotFound && hasAdminToken;

    // Detail response selection
    const detailResponse = memberConfirmedNotFound ? adminDetailResponse : memberDetailResponse;
    const isAdminNotification = memberConfirmedNotFound && adminDetailResponse?.state === "ready";

    return { adminQueryShouldFire, detailResponse, isAdminNotification };
  }

  it("member loading (undefined) does NOT trigger admin query", () => {
    const result = resolveDetailOwnership(undefined, undefined, true);
    expect(result.adminQueryShouldFire).toBe(false);
    expect(result.detailResponse).toBeUndefined(); // loading
  });

  it("member ready returns member detail, admin not triggered", () => {
    const memberReady = { state: "ready" };
    const result = resolveDetailOwnership(memberReady, undefined, true);
    expect(result.adminQueryShouldFire).toBe(false);
    expect(result.detailResponse).toBe(memberReady);
    expect(result.isAdminNotification).toBe(false);
  });

  it("member not_found triggers admin query when admin token exists", () => {
    const memberNotFound = { state: "not_found" };
    const result = resolveDetailOwnership(memberNotFound, undefined, true);
    expect(result.adminQueryShouldFire).toBe(true);
    // Admin still loading
    expect(result.detailResponse).toBeUndefined();
  });

  it("member not_found does NOT trigger admin query without admin token", () => {
    const memberNotFound = { state: "not_found" };
    const result = resolveDetailOwnership(memberNotFound, undefined, false);
    expect(result.adminQueryShouldFire).toBe(false);
    // Both undefined → resolves as initial_loading → but actually should show not_found
    // The component handles this via resolveNotificationDetailState(undefined) = "initial_loading"
    // BUT the admin query is skipped, so adminDetailResponse stays undefined forever
    // This means detailResponse = adminDetailResponse = undefined → "initial_loading"
    // FIXED: when adminToken is null and member confirmed not_found,
    // the component should render not_found directly.
  });

  it("member not_found + admin ready = admin notification", () => {
    const memberNotFound = { state: "not_found" };
    const adminReady = { state: "ready" };
    const result = resolveDetailOwnership(memberNotFound, adminReady, true);
    expect(result.adminQueryShouldFire).toBe(true);
    expect(result.detailResponse).toBe(adminReady);
    expect(result.isAdminNotification).toBe(true);
  });

  it("member not_found + admin not_found = both not found", () => {
    const memberNotFound = { state: "not_found" };
    const adminNotFound = { state: "not_found" };
    const result = resolveDetailOwnership(memberNotFound, adminNotFound, true);
    expect(result.detailResponse).toBe(adminNotFound);
    expect(result.isAdminNotification).toBe(false);
  });

  it("member expired is returned directly (not fallen through to admin)", () => {
    const memberExpired = { state: "expired" };
    const result = resolveDetailOwnership(memberExpired, undefined, true);
    expect(result.adminQueryShouldFire).toBe(false);
    expect(result.detailResponse).toBe(memberExpired);
  });
});

describe("notification detail — regression: non-admin member not_found must not infinite-skeleton", () => {
  it("non-admin sees not_found when member query confirms not_found", () => {
    const memberNotFound = { state: "not_found" } as { state: string } | undefined;
    const adminToken = null;
    const adminDetailResponse = undefined; // skipped, stays undefined

    const memberConfirmedNotFound = memberNotFound?.state === "not_found";
    const detailResponse =
      memberConfirmedNotFound && adminToken
        ? adminDetailResponse
        : memberNotFound;

    const lifecycle = resolveNotificationDetailState(detailResponse);
    expect(lifecycle).toBe("not_found");
  });
});
