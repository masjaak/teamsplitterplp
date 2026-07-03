import { describe, expect, it } from "vitest";
import {
  getAdminReviewStatus,
  isPublicReviewEligible,
  toAdminReviewPayload,
  toPublicReviewPayload,
} from "./lib/publicReviewModeration";

describe("public review moderation projection", () => {
  it("keeps rejected suspicious reviews in the rejected bucket", () => {
    const status = getAdminReviewStatus({
      status: "rejected",
      securityFlagged: true,
      displayName: "Pak Review",
      roleLabel: "Member PLP",
      reviewText: "<script>alert(1)</script>",
    });

    expect(status).toBe("rejected");
  });

  it("prioritizes blocked reviewers over suspicious text", () => {
    const status = getAdminReviewStatus({
      status: "rejected",
      securityFlagged: true,
      reviewerModerationStatus: "blocked",
      displayName: "Pak Review",
      roleLabel: "Member PLP",
      reviewText: "<script>alert(1)</script>",
    });

    expect(status).toBe("blocked");
  });

  it("keeps blocked rows out of the security flagged bucket", () => {
    const shaped = toAdminReviewPayload(
      {
        _id: "review_1",
        status: "rejected",
        securityFlagged: true,
        securityReason: "reviewText: script tag",
        rejectedReason: "blocked_user",
        consentPublic: true,
        isVisible: false,
        displayName: "Pak Review",
        publicTag: "@pakreview",
        roleLabel: "Member PLP",
        reviewText: "<script>alert(1)</script>",
        createdAt: 100,
        updatedAt: 200,
      },
      { reviewerModerationStatus: "blocked" },
    );

    expect(shaped.adminStatus).toBe("blocked");
    expect(shaped.securityFlagged).toBe(false);
    expect(shaped.securityReason).toBeUndefined();
  });

  it("keeps approved reviews approved", () => {
    const status = getAdminReviewStatus({
      status: "approved",
      securityFlagged: false,
      displayName: "Pak Review",
      roleLabel: "Member PLP",
      reviewText: "Mabar jadi lebih rapi dan jelas.",
    });

    expect(status).toBe("approved");
  });

  it("keeps clean pending reviews pending", () => {
    const status = getAdminReviewStatus({
      status: "pending",
      securityFlagged: false,
      displayName: "Pak Review",
      roleLabel: "Member PLP",
      reviewText: "Mabar jadi lebih rapi dan jelas.",
    });

    expect(status).toBe("pending");
  });

  it("flags active suspicious reviews for moderation", () => {
    const status = getAdminReviewStatus({
      status: "pending",
      displayName: "Pak Review",
      roleLabel: "Member PLP",
      reviewText: "<img src=x onerror=alert(1)>",
    });

    expect(status).toBe("security_flagged");
  });
});

describe("public review eligibility", () => {
  const approvedReview = {
    status: "approved" as const,
    consentPublic: true,
    isVisible: true,
    securityFlagged: false,
    displayName: "Pak Review",
    roleLabel: "Member PLP",
    reviewText: "Mabar jadi lebih rapi dan jelas.",
  };

  it("allows only clean approved public reviews", () => {
    expect(isPublicReviewEligible(approvedReview)).toBe(true);
  });

  it("excludes rejected, blocked, hidden, inactive, and security flagged reviews", () => {
    expect(isPublicReviewEligible({ ...approvedReview, status: "rejected" })).toBe(false);
    expect(isPublicReviewEligible({ ...approvedReview, status: "blocked" })).toBe(false);
    expect(isPublicReviewEligible({ ...approvedReview, isVisible: false })).toBe(false);
    expect(isPublicReviewEligible({ ...approvedReview, active: false })).toBe(false);
    expect(isPublicReviewEligible({ ...approvedReview, isActive: false })).toBe(false);
    expect(isPublicReviewEligible({ ...approvedReview, securityFlagged: true })).toBe(false);
    expect(
      isPublicReviewEligible({ ...approvedReview, reviewerModerationStatus: "blocked" }),
    ).toBe(false);
    expect(
      isPublicReviewEligible({
        ...approvedReview,
        reviewText: "<img src=x onerror=alert(1)>",
      }),
    ).toBe(false);
  });
});

describe("public review payload privacy", () => {
  it("omits raw identifiers from the admin payload", () => {
    const shaped = toAdminReviewPayload(
      {
        _id: "review_1",
        clerkUserId: "user_secret",
        displayName: "Pak Review",
        publicTag: "@pakreview",
        avatarUrl: "https://example.com/avatar.png",
        roleLabel: "Member PLP",
        reviewText: "Mabar jadi lebih rapi.",
        consentPublic: true,
        status: "rejected",
        rejectedReason: "blocked_user",
        isVisible: false,
        createdAt: 123,
        updatedAt: 456,
      } as Parameters<typeof toAdminReviewPayload>[0] & { clerkUserId: string },
      { reviewerModerationStatus: "blocked" },
    );

    expect(shaped).toMatchObject({
      _id: "review_1",
      id: "review_1",
      reviewId: "review_1",
      adminStatus: "blocked",
      displayName: "Pak Review",
      publicTag: "@pakreview",
    });
    expect(JSON.stringify(shaped)).not.toContain("user_secret");
    expect("clerkUserId" in shaped).toBe(false);
  });

  it("omits raw identifiers and moderation fields", () => {
    const shaped = toPublicReviewPayload({
      displayName: "Pak Review",
      publicTag: "@pakreview",
      avatarUrl: "https://example.com/avatar.png",
      roleLabel: "Member PLP",
      reviewText: "Mabar jadi lebih rapi.",
      createdAt: 123,
      clerkUserId: "user_secret",
      securityReason: "script tag",
      moderatedBy: "admin",
    } as Parameters<typeof toPublicReviewPayload>[0] & {
      clerkUserId: string;
      securityReason: string;
      moderatedBy: string;
    });

    expect(shaped).toEqual({
      displayName: "Pak Review",
      username: "@pakreview",
      avatarUrl: "https://example.com/avatar.png",
      roleLabel: "Member PLP",
      reviewText: "Mabar jadi lebih rapi.",
      createdAt: 123,
    });
    expect(JSON.stringify(shaped)).not.toContain("user_secret");
    expect("clerkUserId" in shaped).toBe(false);
    expect("securityReason" in shaped).toBe(false);
    expect("moderatedBy" in shaped).toBe(false);
  });
});
