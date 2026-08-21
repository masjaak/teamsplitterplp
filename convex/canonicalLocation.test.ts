import { describe, expect, it } from "vitest";
import {
  canonicalLocationKey,
  resolveCanonicalLocation,
} from "./canonicalLocation";

describe("canonical member location resolver", () => {
  it("resolves Wonosobo to the Wonosobo regency, not Semarang", () => {
    const result = resolveCanonicalLocation({
      province: "Jawa Tengah",
      city: "Kabupaten Wonosobo",
    });

    expect(result).toMatchObject({
      status: "mappable",
      province: "Jawa Tengah",
      city: "Wonosobo",
      locationId: "ID-JT:wonosobo",
    });
    expect(result.lat).toBeGreaterThan(-7.6);
    expect(result.lat).toBeLessThan(-7.1);
    expect(result.lng).toBeGreaterThan(109.5);
    expect(result.lng).toBeLessThan(110.2);
    expect(result.lng).not.toBe(110.4196);
  });

  it("collapses province and city aliases without dropping the administrative identity", () => {
    const a = resolveCanonicalLocation({ province: "D.I Yogyakarta", city: "Kabupaten Bantul" });
    const b = resolveCanonicalLocation({ province: "DIY", city: "bantul" });

    expect(a).toMatchObject({ status: "mappable", province: "DI Yogyakarta", city: "Bantul" });
    expect(b.locationId).toBe(a.locationId);
    expect(canonicalLocationKey("Kab. Tangerang", "Banten")).not.toBe(
      canonicalLocationKey("Kota Tangerang", "Banten"),
    );
    expect(
      resolveCanonicalLocation({ province: "Banten", city: "Kab. Tangerang" }).locationId,
    ).not.toBe(resolveCanonicalLocation({ province: "Banten", city: "Kota Tangerang" }).locationId);
  });

  it("does not let a city label cross province boundaries", () => {
    const result = resolveCanonicalLocation({ province: "Jawa Tengah", city: "Bandung" });

    expect(result.status).toBe("invalid");
    expect(result.reason).toBe("city_province_mismatch");
    expect(result.lat).toBeUndefined();
    expect(result.lng).toBeUndefined();
  });

  it("does not invent coordinates for unknown or province-only locations", () => {
    expect(resolveCanonicalLocation({ province: "Jawa Tengah", city: "Atlantis" })).toMatchObject({
      status: "invalid",
      reason: "unknown_city",
    });
    expect(resolveCanonicalLocation({ province: "Jawa Tengah", city: "Jawa Tengah" })).toMatchObject({
      status: "partial",
      reason: "province_only_city",
    });
    expect(resolveCanonicalLocation({ province: "Jawa Tengah" })).toMatchObject({
      status: "partial",
      reason: "missing_city",
    });
  });

  it.each([
    ["Sumatra", "Sumatera Utara", "Medan"],
    ["Jabodetabek", "DKI Jakarta", "Jakarta Selatan"],
    ["Jawa Barat", "Jawa Barat", "Indramayu"],
    ["Jawa Tengah", "Jawa Tengah", "Wonosobo"],
    ["Jawa Timur", "Jawa Timur", "Surabaya"],
    ["Kalimantan", "Kalimantan Timur", "Samarinda"],
    ["Sulawesi", "Sulawesi Utara", "Manado"],
    ["Bali", "Bali", "Denpasar"],
    ["Maluku", "Maluku", "Ambon"],
    ["Papua", "Papua", "Jayapura"],
  ])("resolves representative production geography: %s", (_region, province, city) => {
    const result = resolveCanonicalLocation({ province, city });
    expect(result.status).toBe("mappable");
    expect(result.locationId).toBeTruthy();
    expect(result.lat).toEqual(expect.any(Number));
    expect(result.lng).toEqual(expect.any(Number));
  });
});
