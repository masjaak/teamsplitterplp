import { describe, expect, it } from "vitest";
import { getAdminReviewStatus, toPublicReviewPayload } from "./lib/publicReviewModeration";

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

describe("public review payload privacy", () => {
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
