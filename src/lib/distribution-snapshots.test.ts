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
});
