// TDD (red → green) for Phase 4 unified member-source helpers. Pure (no
// Convex/DOM). These define the SAFE shape used by app/internal features
// (map, directory, profile card, admin picker) so private fields never
// leak and status/display rules live in one tested place.

import { describe, it, expect } from "vitest";
import {
  toSafeMemberDatabaseRow,
  isUsableMemberRow,
  isPublicSafeMemberRow,
  formatMemberDisplayName,
  formatMemberLocation,
  formatMemberRoleRank,
  deriveMemberStatusBadge,
  aggregateMemberDistribution,
  USABLE_STATUSES,
  type RawMemberRow,
} from "./member-source";

function raw(o: Partial<RawMemberRow>): RawMemberRow {
  return { id: "r1", status: "unclaimed", ...o };
}

describe("toSafeMemberDatabaseRow", () => {
  it("strips phone, email, and never carries rawRow", () => {
    const safe = toSafeMemberDatabaseRow(
      raw({
        email: "budi@mail.com",
        phone: "628123",
        mlbbNickname: "Bedebah",
        // @ts-expect-error rawRow must not exist on the input we accept, but guard anyway
        rawRow: "{...}",
      }),
    );
    expect((safe as unknown as Record<string, unknown>).phone).toBeUndefined();
    expect((safe as unknown as Record<string, unknown>).email).toBeUndefined();
    expect((safe as unknown as Record<string, unknown>).rawRow).toBeUndefined();
    expect(safe.mlbbNickname).toBe("Bedebah");
  });

  it("keeps UI display fields without internal linkage or claim metadata", () => {
    const safe = toSafeMemberDatabaseRow(
      raw({
        mlbbNickname: "Bedebah",
        role: "Roam",
        rank: "Mythic",
        city: "Semarang",
        province: "Jawa Tengah",
        status: "claimed",
        matchedProfileId: "prof_1",
      }),
    );
    expect(safe.role).toBe("Roam");
    expect(safe.rank).toBe("Mythic");
    expect(safe.city).toBe("Semarang");
    expect(safe.province).toBe("Jawa Tengah");
    expect(safe).not.toHaveProperty("id");
    expect(safe).not.toHaveProperty("mlbbId");
    expect(safe).not.toHaveProperty("isClaimed");
    expect(safe).not.toHaveProperty("matchedProfileId");
  });

  it("normalizes null fields to undefined", () => {
    const safe = toSafeMemberDatabaseRow(raw({ mlbbNickname: null, city: null }));
    expect(safe.mlbbNickname).toBeUndefined();
    expect(safe.city).toBeUndefined();
  });
});

describe("isUsableMemberRow / isPublicSafeMemberRow", () => {
  it("claimed + unclaimed are usable", () => {
    expect(isUsableMemberRow(raw({ status: "claimed" }))).toBe(true);
    expect(isUsableMemberRow(raw({ status: "unclaimed" }))).toBe(true);
    expect(USABLE_STATUSES).toEqual(["unclaimed", "claimed"]);
  });
  it("duplicate, inactive, needs_review are NOT usable", () => {
    expect(isUsableMemberRow(raw({ status: "duplicate" }))).toBe(false);
    expect(isUsableMemberRow(raw({ status: "inactive" }))).toBe(false);
    expect(isUsableMemberRow(raw({ status: "needs_review" }))).toBe(false);
  });
  it("public-safe matches usable (Phase 4: no extra public exposure)", () => {
    expect(isPublicSafeMemberRow(raw({ status: "claimed" }))).toBe(true);
    expect(isPublicSafeMemberRow(raw({ status: "duplicate" }))).toBe(false);
  });
});

describe("formatMemberDisplayName", () => {
  it("prefers mlbbNickname > plpUsername > displayName > fallback", () => {
    expect(
      formatMemberDisplayName(raw({ mlbbNickname: "Nick", plpUsername: "u", displayName: "D" })),
    ).toBe("Nick");
    expect(formatMemberDisplayName(raw({ plpUsername: "u", displayName: "D" }))).toBe("u");
    expect(formatMemberDisplayName(raw({ displayName: "D" }))).toBe("D");
    expect(formatMemberDisplayName(raw({}))).toBe("Member PLP");
  });
});

describe("formatMemberLocation / formatMemberRoleRank", () => {
  it("formats location with fallback", () => {
    expect(formatMemberLocation(raw({ city: "Semarang", province: "Jateng" }))).toBe(
      "Semarang, Jateng",
    );
    expect(formatMemberLocation(raw({ city: "Solo" }))).toBe("Solo");
    expect(formatMemberLocation(raw({}))).toBe("Domisili belum diisi");
  });
  it("formats role/rank with fallbacks", () => {
    expect(formatMemberRoleRank(raw({ role: "Roam", rank: "Mythic" }))).toEqual({
      role: "Roam",
      rank: "Mythic",
    });
    expect(formatMemberRoleRank(raw({}))).toEqual({
      role: "Role belum diisi",
      rank: "Rank belum diisi",
    });
  });
});

describe("deriveMemberStatusBadge", () => {
  it("maps each status to a label + tone", () => {
    expect(deriveMemberStatusBadge("claimed").label).toBe("Tersambung");
    expect(deriveMemberStatusBadge("unclaimed").label).toBe("Belum tersambung");
    expect(deriveMemberStatusBadge("duplicate").label).toBe("Duplicate");
    expect(deriveMemberStatusBadge("needs_review").label).toBe("Perlu dicek");
    expect(deriveMemberStatusBadge("inactive").label).toBe("Nonaktif");
    expect(typeof deriveMemberStatusBadge("claimed").tone).toBe("string");
  });
});

describe("aggregateMemberDistribution", () => {
  const rows: RawMemberRow[] = [
    raw({ id: "1", status: "claimed", city: "Semarang", province: "Jawa Tengah" }),
    raw({ id: "2", status: "unclaimed", city: "Solo", province: "Jawa Tengah" }),
    raw({ id: "3", status: "claimed", city: "Bandung", province: "Jawa Barat" }),
    raw({ id: "4", status: "duplicate", city: "Medan", province: "Sumut" }), // excluded
    raw({ id: "5", status: "inactive", city: "Medan", province: "Sumut" }), // excluded
    raw({ id: "6", status: "needs_review", city: "X", province: "Y" }), // excluded
    raw({ id: "7", status: "unclaimed" }), // no location → unknown
  ];

  it("counts usable members and claimed/unclaimed", () => {
    const agg = aggregateMemberDistribution(rows);
    expect(agg.totalMembers).toBe(4); // 1,2,3,7
    expect(agg.totalClaimed).toBe(2);
    expect(agg.totalUnclaimed).toBe(2);
  });

  it("excludes duplicate/inactive/needs_review", () => {
    const agg = aggregateMemberDistribution(rows);
    const provinces = agg.provinces.map((p) => p.province);
    expect(provinces).not.toContain("Sumut");
    expect(provinces).not.toContain("Y");
  });

  it("groups by province + city and counts distinct", () => {
    const agg = aggregateMemberDistribution(rows);
    expect(agg.totalProvinces).toBe(2); // Jawa Tengah, Jawa Barat
    expect(agg.totalCities).toBe(3); // Semarang, Solo, Bandung
    const jateng = agg.provinces.find((p) => p.province === "Jawa Tengah");
    expect(jateng?.count).toBe(2);
    expect(jateng?.claimedCount).toBe(1);
    expect(jateng?.unclaimedCount).toBe(1);
    expect(jateng?.cities.map((c) => c.city).sort()).toEqual(["Semarang", "Solo"]);
  });

  it("counts rows with no city/province as unknownLocationCount", () => {
    const agg = aggregateMemberDistribution(rows);
    expect(agg.unknownLocationCount).toBe(1); // row 7
  });

  it("returns zeros for an empty input", () => {
    const agg = aggregateMemberDistribution([]);
    expect(agg).toEqual({
      totalMembers: 0,
      totalClaimed: 0,
      totalUnclaimed: 0,
      totalCities: 0,
      totalProvinces: 0,
      unknownLocationCount: 0,
      provinces: [],
    });
  });
});
