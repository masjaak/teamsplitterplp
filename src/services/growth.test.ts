import { describe, expect, it } from "vitest";
import { computeGrowth } from "./growth";

describe("canonical province growth", () => {
  it("compares a canonical province ID with a legacy aliased snapshot", () => {
    const result = computeGrowth(
      {
        cities: [
          {
            city: "Tangerang Selatan",
            province: "Banten",
            provinceId: "ID-BT",
            locationId: "ID-BT:tangerang-selatan",
            count: 3,
            lat: -6.29,
            lng: 106.72,
            members: [],
            resolved: true,
          },
        ],
        provinces: [{ province: "Banten", provinceId: "ID-BT", count: 3 }],
      },
      {
        cities: [
          {
            city: "Tangsel",
            province: "banteng",
            count: 1,
            lat: -6.29,
            lng: 106.72,
            members: [],
            resolved: true,
          },
        ],
        provinces: [{ province: "banteng", count: 1 }],
      },
    );

    expect(result.perProvince.get("Banten")).toBe(2);
    expect(result.fastestGrowing).toEqual({ province: "Banten", delta: 2 });
  });
});
