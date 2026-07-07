import { describe, expect, it } from "vitest";
import {
  buildUnresolvedDuplicateGroups,
  type DuplicateCandidateRow,
} from "./lib/memberDatabaseAdminCore";

const row = (id: string, patch: Partial<DuplicateCandidateRow>): DuplicateCandidateRow => ({
  _id: id,
  status: "unclaimed",
  ...patch,
});

describe("member database duplicate groups", () => {
  it("groups two unresolved rows with the same normalized email", () => {
    const groups = buildUnresolvedDuplicateGroups([
      row("a", { email: "  BUDI@MAIL.COM " }),
      row("b", { email: "budi@mail.com" }),
      row("c", { email: "other@mail.com" }),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({
      groupKey: "email:budi@mail.com",
      groupType: "email",
      confidence: "strong",
    });
    expect(groups[0].rows.map((r) => String(r._id)).sort()).toEqual(["a", "b"]);
  });

  it("ignores empty email, phone, mlbbId, and username values", () => {
    const groups = buildUnresolvedDuplicateGroups([
      row("a", { email: "", phone: "", mlbbId: "", plpUsername: "" }),
      row("b", { email: "   ", phone: " - ", mlbbId: " ", plpUsername: " " }),
    ]);

    expect(groups).toEqual([]);
  });

  it("returns an empty list instead of throwing for empty rows and non-string spreadsheet values", () => {
    expect(() =>
      buildUnresolvedDuplicateGroups([
        row("a", { email: null, phone: undefined, mlbbId: 12345, plpUsername: null }),
      ]),
    ).not.toThrow();
    expect(
      buildUnresolvedDuplicateGroups([
        row("a", { email: null, phone: undefined, mlbbId: 12345, plpUsername: null }),
      ]),
    ).toEqual([]);
  });

  it("normalizes phone and mlbbId before grouping", () => {
    const groups = buildUnresolvedDuplicateGroups([
      row("phone-a", { phone: "0812 345" }),
      row("phone-b", { phone: "+62 812-345" }),
      row("mlbb-a", { mlbbId: "12 34" }),
      row("mlbb-b", { mlbbId: "1234" }),
    ]);

    expect(groups.map((g) => g.groupKey).sort()).toEqual(["mlbbId:1234", "phone:62812345"]);
  });

  it("does not keep resolved duplicate or inactive rows in unresolved groups", () => {
    const groups = buildUnresolvedDuplicateGroups([
      row("a", { email: "dup@mail.com", status: "unclaimed" }),
      row("b", { email: "dup@mail.com", status: "duplicate" }),
      row("c", { phone: "6281", status: "inactive" }),
      row("d", { phone: "6281", status: "unclaimed" }),
    ]);

    expect(groups).toEqual([]);
  });

  it("suggests the single claimed row as canonical when safe", () => {
    const groups = buildUnresolvedDuplicateGroups([
      row("a", { email: "dup@mail.com", status: "claimed", matchedClerkUserId: "user_1" }),
      row("b", { email: "dup@mail.com", status: "unclaimed" }),
    ]);

    expect(groups[0].suggestedCanonicalId).toBe("a");
  });
});
