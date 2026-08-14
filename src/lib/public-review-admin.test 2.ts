import { describe, expect, it } from "vitest";
import { countAdminReviews, filterAdminReviews, normalizeAdminStatus } from "./public-review-admin";

describe("public review admin helpers", () => {
  const rows = [
    { adminStatus: "pending" as const, updatedAt: 100 },
    { adminStatus: "security_flagged" as const, updatedAt: 400 },
    { adminStatus: "approved" as const, updatedAt: 300 },
    { adminStatus: "rejected" as const, updatedAt: 200 },
    { adminStatus: "blocked" as const, updatedAt: 500 },
    { adminStatus: "rejected" as const, updatedAt: 600 },
  ];

  it("counts tabs from adminStatus only", () => {
    expect(countAdminReviews(rows)).toEqual({
      pending: 1,
      securityFlagged: 1,
      approved: 1,
      rejected: 2,
      blocked: 1,
      unknown: 0,
    });
  });

  it("filters rows by adminStatus and keeps moderation sort order", () => {
    expect(filterAdminReviews(rows, "all").map((row) => row.adminStatus)).toEqual([
      "security_flagged",
      "pending",
      "approved",
      "rejected",
      "rejected",
      "blocked",
    ]);
    expect(filterAdminReviews(rows, "rejected").map((row) => row.updatedAt)).toEqual([600, 200]);
  });

  it("does not produce a blank badge when adminStatus is missing", () => {
    expect(normalizeAdminStatus({ status: "approved" })).toBe("approved");
    expect(normalizeAdminStatus({ adminStatus: undefined, status: undefined })).toBe("unknown");
    expect(countAdminReviews([{ updatedAt: 1 }])).toMatchObject({ unknown: 1 });
  });
});
