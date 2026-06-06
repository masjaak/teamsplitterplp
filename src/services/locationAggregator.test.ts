import { describe, it, expect } from "vitest";
import { getProvinceForCity } from "./locationAggregator";

// ---------------------------------------------------------------------------
// Pure helper: city → province auto-resolution
// ---------------------------------------------------------------------------
//
// Used by the Excel uploader and the location aggregator so admins can
// upload a sheet with only a city column — the province auto-fills via
// this lookup. Same data set as CITY_COORDS so every plotted city has
// a matching province label on the public dashboard.
//
// Lookup is case-insensitive and tolerates the "Kota " administrative
// prefix that Indonesian census forms emit (e.g. "Kota Bandung").
// Unknown cities collapse to `null`; the upstream aggregator falls
// back to "Unknown" so legacy rows still validate.

describe("getProvinceForCity", () => {
  it("resolves Jakarta to DKI Jakarta", () => {
    expect(getProvinceForCity("Jakarta")).toBe("DKI Jakarta");
  });

  it("resolves Bandung to Jawa Barat", () => {
    expect(getProvinceForCity("Bandung")).toBe("Jawa Barat");
  });

  it("resolves Surabaya to Jawa Timur", () => {
    expect(getProvinceForCity("Surabaya")).toBe("Jawa Timur");
  });

  it("is case-insensitive", () => {
    expect(getProvinceForCity("BANDUNG")).toBe("Jawa Barat");
    expect(getProvinceForCity("bandung")).toBe("Jawa Barat");
    expect(getProvinceForCity("BaNdUnG")).toBe("Jawa Barat");
  });

  it("trims surrounding whitespace", () => {
    expect(getProvinceForCity("  Bandung  ")).toBe("Jawa Barat");
  });

  it("strips the 'Kota ' administrative prefix", () => {
    expect(getProvinceForCity("Kota Bandung")).toBe("Jawa Barat");
    expect(getProvinceForCity("kota Bandung")).toBe("Jawa Barat");
    expect(getProvinceForCity("KOTA BANDUNG")).toBe("Jawa Barat");
  });

  it("resolves multi-word cities (Bandar Lampung, Tangerang Selatan)", () => {
    expect(getProvinceForCity("Bandar Lampung")).toBe("Lampung");
    expect(getProvinceForCity("Tangerang Selatan")).toBe("Banten");
  });

  it("returns null for unknown cities", () => {
    expect(getProvinceForCity("Atlantis")).toBeNull();
    expect(getProvinceForCity("Mordor")).toBeNull();
  });

  it("returns null for empty / whitespace-only / non-string input (defensive)", () => {
    expect(getProvinceForCity("")).toBeNull();
    expect(getProvinceForCity("   ")).toBeNull();
    expect(getProvinceForCity(null as unknown as string)).toBeNull();
    expect(getProvinceForCity(undefined as unknown as string)).toBeNull();
  });

  it("covers every city in CITY_COORDS — no plotted city without a province", async () => {
    // Sanity: pull the keys from the real coords table and assert each
    // resolves to a non-null province. Catches "added a city, forgot
    // the province" regressions.
    const mod = await import("./locationAggregator");
    const cityKeys = Object.keys(
      (mod as unknown as { CITY_COORDS: Record<string, unknown> })
        .CITY_COORDS,
    );
    for (const key of cityKeys) {
      expect(getProvinceForCity(key), `missing province for ${key}`).not.toBeNull();
    }
  });
});
