import { describe, expect, it } from "vitest";
import { rowToSnapshot } from "./distribution-snapshots";

describe("public distribution snapshot adapter", () => {
  it("keeps aggregate city data usable when the server omits member names", () => {
    const snapshot = rowToSnapshot({
      _id: "snapshot_1",
      name: "Public aggregate",
      status: "active",
      uploadedBy: "Admin",
      uploadedAt: 10,
      totalMembers: 2,
      totalCities: 1,
      totalProvinces: 1,
      coverage: 100,
      data: JSON.stringify({
        cities: [
          {
            city: "Jakarta",
            province: "DKI Jakarta",
            count: 2,
            lat: -6.2,
            lng: 106.8,
            resolved: true,
          },
        ],
        provinces: [{ province: "DKI Jakarta", count: 2 }],
      }),
    });

    expect(snapshot.data.cities[0]).toMatchObject({ city: "Jakarta", count: 2, members: [] });
  });

  it("maps lifecycle metadata for canonical aggregates", () => {
    const snapshot = rowToSnapshot({
      _id: "snapshot_2",
      name: "Canonical aggregate",
      status: "draft",
      uploadedBy: "Admin",
      uploadedAt: 10,
      generatedAt: 10,
      sourceMemberCount: 3,
      freshnessStatus: "fresh",
      totalMembers: 3,
      totalCities: 1,
      totalProvinces: 1,
      coverage: 100,
      data: JSON.stringify({
        cities: [{ city: "Bandung", province: "Jawa Barat", count: 3 }],
        provinces: [{ province: "Jawa Barat", count: 3 }],
      }),
    });

    expect(snapshot.status).toBe("draft");
    expect(snapshot.generatedAt).toBe(10);
    expect(snapshot.sourceMemberCount).toBe(3);
    expect(snapshot.freshnessStatus).toBe("fresh");
    expect(snapshot.data.cities[0]).toMatchObject({ city: "Bandung", count: 3, members: [] });
  });

  it("preserves member list per city when provided in canonical aggregate JSON", () => {
    const snapshot = rowToSnapshot({
      _id: "snapshot_3",
      name: "Member drilldown aggregate",
      status: "active",
      uploadedBy: "Admin",
      uploadedAt: 10,
      totalMembers: 21,
      totalCities: 1,
      totalProvinces: 1,
      coverage: 100,
      data: JSON.stringify({
        cities: [
          {
            city: "Tangerang Selatan",
            province: "Banten",
            count: 2,
            members: ["Member Alpha", "Member Beta"],
          },
        ],
        provinces: [{ province: "Banten", count: 2 }],
      }),
    });

    expect(snapshot.data.cities[0].members).toEqual(["Member Alpha", "Member Beta"]);
  });
});
