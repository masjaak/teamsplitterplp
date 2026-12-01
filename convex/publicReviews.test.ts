import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import {
  buildApprovedReviewPatch,
  buildBlockedReviewPatch,
  buildRejectedReviewPatch,
  buildReviewMutationResult,
  buildSubmittedReviewPatch,
} from "./lib/publicReviewState";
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

  it("prioritizes blocked review moderation status over suspicious text", () => {
    const status = getAdminReviewStatus({
      status: "pending",
      moderationStatus: "blocked",
      securityFlagged: true,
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
    expect(shaped.securityFlagged).toBe(true);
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

  it("projects clean submitted reviews to pending", () => {
    const submitted = buildSubmittedReviewPatch({
      displayName: "Pak Review",
      publicTag: "@pakreview",
      roleLabel: "MEMBER PLP",
      reviewText: "Mabar jadi lebih rapi dan enak dipantau admin.",
      now: 123,
    });

    expect(getAdminReviewStatus(submitted)).toBe("pending");
  });

  it("projects suspicious submitted reviews to security_flagged", () => {
    const submitted = buildSubmittedReviewPatch({
      displayName: "Pak Review",
      publicTag: "@pakreview",
      roleLabel: "MEMBER PLP",
      reviewText: "<img src=x onerror=alert(1)>",
      securityReason: "reviewText: html tag",
      now: 123,
    });

    expect(getAdminReviewStatus(submitted)).toBe("security_flagged");
  });

  it("projects approve mutation results to approved", () => {
    expect(
      getAdminReviewStatus({
        ...buildApprovedReviewPatch({ now: 123, moderatedBy: "admin" }),
        displayName: "Pak Review",
        roleLabel: "Member PLP",
        reviewText: "Mabar jadi lebih rapi dan jelas.",
      }),
    ).toBe("approved");
  });

  it("projects reject mutation results to rejected", () => {
    expect(
      getAdminReviewStatus({
        ...buildRejectedReviewPatch({ now: 123, moderatedBy: "admin" }),
        displayName: "Pak Review",
        roleLabel: "Member PLP",
        reviewText: "Mabar jadi lebih rapi dan jelas.",
      }),
    ).toBe("rejected");
  });

  it("projects block mutation results to blocked", () => {
    expect(
      getAdminReviewStatus({
        ...buildBlockedReviewPatch({ now: 123, moderatedBy: "admin" }),
        displayName: "Pak Review",
        roleLabel: "Member PLP",
        reviewText: "Mabar jadi lebih rapi dan jelas.",
      }),
    ).toBe("blocked");
  });

  it("builds block patches that hide and deactivate affected reviews", () => {
    expect(
      buildBlockedReviewPatch({ now: 123, moderatedBy: "admin", blockedReason: "spam" }),
    ).toMatchObject({
      status: "blocked",
      isVisible: false,
      active: false,
      blockedAt: 123,
      blockedReason: "spam",
      moderatedAt: 123,
      moderatedBy: "admin",
      updatedAt: 123,
    });
  });

  it("returns a concrete adminStatus for every admin payload", () => {
    const rows = [
      { status: "pending", securityFlagged: false },
      { status: "pending", securityFlagged: true },
      { status: "security_flagged", securityFlagged: true },
      { status: "approved", securityFlagged: false },
      { status: "rejected", securityFlagged: true },
      { status: "blocked", securityFlagged: true },
    ];

    const shaped = rows.map((row, index) =>
      toAdminReviewPayload({
        _id: `review_${index}`,
        displayName: "Pak Review",
        publicTag: "@pakreview",
        roleLabel: "Member PLP",
        reviewText: "Mabar jadi lebih rapi dan jelas.",
        consentPublic: true,
        isVisible: row.status === "approved",
        createdAt: 100,
        updatedAt: 200,
        ...row,
      }),
    );

    expect(shaped.map((row) => row.adminStatus)).toEqual([
      "pending",
      "security_flagged",
      "security_flagged",
      "approved",
      "rejected",
      "blocked",
    ]);
    expect(shaped.every((row) => typeof row.adminStatus === "string")).toBe(true);
  });

  it("projects submitted reviews into the admin queue payload", () => {
    const submitted = buildSubmittedReviewPatch({
      displayName: "Pak Review",
      publicTag: "@pakreview",
      roleLabel: "MEMBER PLP",
      reviewText: "Mabar jadi lebih rapi dan enak dipantau admin.",
      now: 123,
    });

    const shaped = toAdminReviewPayload({
      _id: "review_submit",
      createdAt: 123,
      ...submitted,
    });

    expect(shaped).toMatchObject({
      reviewId: "review_submit",
      adminStatus: "pending",
      reviewText: "Mabar jadi lebih rapi dan enak dipantau admin.",
      consentPublic: true,
      isVisible: false,
    });
  });

  it("builds mutation results with ok and the final adminStatus", () => {
    expect(buildReviewMutationResult("review_approved", "approved")).toMatchObject({
      ok: true,
      reviewId: "review_approved",
      adminStatus: "approved",
    });
    expect(buildReviewMutationResult("review_rejected", "rejected")).toMatchObject({
      ok: true,
      reviewId: "review_rejected",
      adminStatus: "rejected",
    });
    expect(buildReviewMutationResult("review_blocked", "blocked")).toMatchObject({
      ok: true,
      reviewId: "review_blocked",
      adminStatus: "blocked",
    });
  });

  it("does not treat mismatched mutation status as a successful final state", () => {
    expect(buildReviewMutationResult("review_approved", "approved")).not.toMatchObject({
      adminStatus: "rejected",
    });
    expect(buildReviewMutationResult("review_rejected", "rejected")).not.toMatchObject({
      adminStatus: "approved",
    });
    expect(buildReviewMutationResult("review_blocked", "blocked")).not.toMatchObject({
      adminStatus: "security_flagged",
    });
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

  it("keeps legacy approved rows public when optional visibility flags are absent", () => {
    const { isVisible, ...legacyApprovedReview } = approvedReview;

    expect(isPublicReviewEligible(legacyApprovedReview)).toBe(true);
  });

  it("excludes rejected, blocked, hidden, inactive, and security flagged reviews", () => {
    expect(isPublicReviewEligible({ ...approvedReview, status: "pending" })).toBe(false);
    expect(isPublicReviewEligible({ ...approvedReview, status: "rejected" })).toBe(false);
    expect(isPublicReviewEligible({ ...approvedReview, status: "blocked" })).toBe(false);
    expect(isPublicReviewEligible({ ...approvedReview, adminStatus: "blocked" })).toBe(false);
    expect(isPublicReviewEligible({ ...approvedReview, moderationStatus: "blocked" })).toBe(false);
    expect(isPublicReviewEligible({ ...approvedReview, status: "security_flagged" })).toBe(false);
    expect(isPublicReviewEligible({ ...approvedReview, isVisible: false })).toBe(false);
    expect(isPublicReviewEligible({ ...approvedReview, active: false })).toBe(false);
    expect(isPublicReviewEligible({ ...approvedReview, isActive: false })).toBe(false);
    expect(isPublicReviewEligible({ ...approvedReview, securityFlagged: true })).toBe(false);
    expect(isPublicReviewEligible({ ...approvedReview, reviewerModerationStatus: "blocked" })).toBe(
      false,
    );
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

describe("review block flow contracts", () => {
  const projectRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));

  it("block mutation accepts reviewId and does not accept frontend clerkUserId", () => {
    const source = readFileSync(resolve(projectRoot, "convex/publicReviews.ts"), "utf8");
    const mutationStart = source.indexOf("export const setReviewerModerationStatus = mutation");
    const submitStart = source.indexOf("export const submit = mutation");
    const blockMutation = source.slice(mutationStart, submitStart);

    expect(blockMutation).toContain('reviewId: v.id("publicReviews")');
    expect(blockMutation).not.toContain("clerkUserId: v.string()");
    expect(blockMutation).toContain("const review = await ctx.db.get(reviewId)");
    expect(blockMutation).toContain('q.eq("clerkUserId", review.clerkUserId)');
    expect(blockMutation).toContain("sourceReviewId: String(reviewId)");
    expect(blockMutation).toContain("affectedReviewIds");
  });

  it("approve and reject mutation accepts reviewId and verifies projected status", () => {
    const source = readFileSync(resolve(projectRoot, "convex/publicReviews.ts"), "utf8");
    const mutationStart = source.indexOf("export const setStatus = mutation");
    const mutationEnd = source.indexOf("export const setVisibility = mutation");
    const setStatusMutation = source.slice(mutationStart, mutationEnd);

    expect(setStatusMutation).toContain('reviewId: v.id("publicReviews")');
    expect(setStatusMutation).not.toContain('id: v.id("publicReviews")');
    expect(setStatusMutation).toContain("const row = await ctx.db.get(reviewId)");
    expect(setStatusMutation).toContain('adminStatus !== "approved"');
    expect(setStatusMutation).toContain('adminStatus !== "rejected"');
    expect(setStatusMutation).toContain(
      'return buildReviewMutationResult(String(reviewId), "approved")',
    );
    expect(setStatusMutation).toContain(
      'return buildReviewMutationResult(String(reviewId), "rejected")',
    );
  });

  it("frontend block handler sends reviewId and validates the blocked result", () => {
    const source = readFileSync(
      resolve(projectRoot, "src/features/admin/review-approval/useReviewApproval.ts"),
      "utf8",
    );
    const handlerStart = source.indexOf("async function updateReviewerModeration");
    const handlerEnd = source.indexOf("\n  return {", handlerStart);
    const handler = source.slice(handlerStart, handlerEnd);

    expect(handler).toContain("reviewId: string");
    expect(handler).toContain("reviewId,");
    expect(handler).not.toContain("clerkUserId");
    expect(handler).toContain('result.adminStatus !== "blocked"');
    expect(handler).toContain("result.sourceReviewId !== reviewId");
    expect(handler).toContain("!result.affectedReviewIds?.includes(reviewId)");
  });

  it("frontend approve and reject handler sends reviewId and validates mutation result only", () => {
    const source = readFileSync(
      resolve(projectRoot, "src/features/admin/review-approval/useReviewApproval.ts"),
      "utf8",
    );
    const handlerStart = source.indexOf("async function updateReviewStatus");
    const handlerEnd = source.indexOf("async function updateReviewVisibility", handlerStart);
    const handler = source.slice(handlerStart, handlerEnd);

    expect(handler).toContain("reviewId: string");
    expect(handler).toContain("reviewId,");
    expect(handler).not.toContain("clerkUserId");
    expect(handler).toContain("result.reviewId !== reviewId");
    expect(handler).toContain("result.adminStatus !== status");
    // Persistent overrides masked reactive hide/reject/block readback.
    // Mounted workflow regressions own query-to-presentation parity.
    expect(source).not.toContain("reviewOverrides");
  });
});

it("uses the pending status index for the admin badge without bypassing moderation or capability", () => {
  const projectRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const source = readFileSync(resolve(projectRoot, "convex/publicReviews.ts"), "utf8");
  const handler = source.slice(source.indexOf("export const pendingCount = query"), source.indexOf("export const listForAdmin = query"));
  expect(handler).toContain('.withIndex("by_status", (q) => q.eq("status", "pending"))');
  expect(handler).toContain('requireAdminCapability(ctx, adminToken, "review_approval")');
  expect(handler).toContain("reviewerModerationStatus: profile?.moderationStatus");
  expect(handler).toContain('status === "pending"');
});
