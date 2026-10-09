import { describe, expect, it } from "vitest";
import { resolvePendingReviewAccess } from "./pending-review-access";
import { rootApplicationSource } from "./__tests__/root-source";

const rootSource = rootApplicationSource;

describe("resolvePendingReviewAccess", () => {
  it("allows only review-safe member routes and redirects every other app route", () => {
    expect(resolvePendingReviewAccess("/home")).toEqual({ allowed: true });
    expect(resolvePendingReviewAccess("/inbox/notification_1")).toEqual({ allowed: true });
    expect(resolvePendingReviewAccess("/profile")).toEqual({ allowed: true });
    expect(resolvePendingReviewAccess("/community-invite/notification_1")).toEqual({
      allowed: true,
    });
    expect(resolvePendingReviewAccess("/room/abc123")).toEqual({
      allowed: false,
      redirectTo: "/home",
    });
    expect(resolvePendingReviewAccess("/history")).toEqual({ allowed: false, redirectTo: "/home" });
    expect(resolvePendingReviewAccess("/turnamen")).toEqual({
      allowed: false,
      redirectTo: "/home",
    });
  });

  it("holds protected content while a pending member is redirected home", () => {
    expect(rootSource).toContain(
      'if (internalDestination) {\n    return <PlpLoadingScreen message="Mengarahkan..." />;\n  }',
    );
  });
});
