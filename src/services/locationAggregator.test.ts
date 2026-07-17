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

  it("resolves common Indonesian city/province abbreviations", () => {
    // City-level shorthands
    expect(getProvinceForCity("Tangsel")).toBe("Banten");
    expect(getProvinceForCity("Bandar")).toBe("Lampung");
    expect(getProvinceForCity("Jogja")).toBe("DI Yogyakarta");
    expect(getProvinceForCity("Jogjakarta")).toBe("DI Yogyakarta");
    expect(getProvinceForCity("Yogya")).toBe("DI Yogyakarta");
    expect(getProvinceForCity("Surakarta")).toBe("Jawa Tengah"); // = Solo
    expect(getProvinceForCity("DKI")).toBe("DKI Jakarta");
    expect(getProvinceForCity("Bdg")).toBe("Jawa Barat");
    expect(getProvinceForCity("Sby")).toBe("Jawa Timur");
  });

  it("resolves province-level shorthands by mapping to a major city in that province", () => {
    // Province shorthands (admin sometimes types the province abbrev
    // instead of a city). We pick a representative city per province
    // so the dot still plots — admin can refine later.
    expect(getProvinceForCity("Kalteng")).toBe("Kalimantan Tengah");
    expect(getProvinceForCity("Kalsel")).toBe("Kalimantan Selatan");
    expect(getProvinceForCity("Kaltim")).toBe("Kalimantan Timur");
    expect(getProvinceForCity("Kalbar")).toBe("Kalimantan Barat");
    expect(getProvinceForCity("Kaltara")).toBe("Kalimantan Utara");
    expect(getProvinceForCity("Sumut")).toBe("Sumatera Utara");
    expect(getProvinceForCity("Sumbar")).toBe("Sumatera Barat");
    expect(getProvinceForCity("Sumsel")).toBe("Sumatera Selatan");
    expect(getProvinceForCity("Jateng")).toBe("Jawa Tengah");
    expect(getProvinceForCity("Jatim")).toBe("Jawa Timur");
    expect(getProvinceForCity("Jabar")).toBe("Jawa Barat");
    expect(getProvinceForCity("Sulsel")).toBe("Sulawesi Selatan");
    expect(getProvinceForCity("Sulut")).toBe("Sulawesi Utara");
    expect(getProvinceForCity("NTT")).toBe("Nusa Tenggara Timur");
    expect(getProvinceForCity("NTB")).toBe("Nusa Tenggara Barat");
  });

  it("aliases are case-insensitive and tolerate whitespace", () => {
    expect(getProvinceForCity("TANGSEL")).toBe("Banten");
    expect(getProvinceForCity("  jogja  ")).toBe("DI Yogyakarta");
    expect(getProvinceForCity("kalteng")).toBe("Kalimantan Tengah");
  });

  it("merges common typos to canonical city (Selafan / Selatang → Selatan)", () => {
    expect(getProvinceForCity("Tangerang Selafan")).toBe("Banten");
    expect(getProvinceForCity("Tangerang Selatang")).toBe("Banten");
  });

  it("handles new Tangsel one-character typos (Tangxel/Tagsel/Tngsel)", () => {
    expect(getProvinceForCity("Tangxel")).toBe("Banten");
    expect(getProvinceForCity("Tangsl")).toBe("Banten");
    expect(getProvinceForCity("Tagsel")).toBe("Banten");
    expect(getProvinceForCity("Tngsel")).toBe("Banten");
  });

  it("collapses Jakarta administrative sub-cities into the parent province", () => {
    // Sub-cities resolve to their OWN canonical key (distinct from
    // umbrella "Jakarta") but share the DKI Jakarta province label.
    expect(getProvinceForCity("Jakarta Selatan")).toBe("DKI Jakarta");
    expect(getProvinceForCity("Jakarta Timur")).toBe("DKI Jakarta");
    expect(getProvinceForCity("Jaksel")).toBe("DKI Jakarta");
    expect(getProvinceForCity("Jakpus")).toBe("DKI Jakarta");
    expect(getProvinceForCity("Jakut")).toBe("DKI Jakarta");
    expect(getProvinceForCity("Jakbar")).toBe("DKI Jakarta");
    expect(getProvinceForCity("Jaktim")).toBe("DKI Jakarta");
    // Jakarta umbrella stays its own bucket.
    expect(getProvinceForCity("Jakarta")).toBe("DKI Jakarta");
    expect(getProvinceForCity("DKI")).toBe("DKI Jakarta");
  });

  it("resolves new cities added in this pass (Banda Aceh, Cepu, Kendal, etc.)", () => {
    expect(getProvinceForCity("Banda Aceh")).toBe("Aceh");
    expect(getProvinceForCity("Aceh")).toBe("Aceh"); // shorthand
    expect(getProvinceForCity("Cepu")).toBe("Jawa Tengah");
    expect(getProvinceForCity("Kendal")).toBe("Jawa Tengah");
    expect(getProvinceForCity("Tulungagung")).toBe("Jawa Timur");
    expect(getProvinceForCity("Sidoarjo")).toBe("Jawa Timur");
    expect(getProvinceForCity("Banyuwangi")).toBe("Jawa Timur");
    expect(getProvinceForCity("Cikarang")).toBe("Jawa Barat");
    expect(getProvinceForCity("Karawang")).toBe("Jawa Barat");
    expect(getProvinceForCity("Sleman")).toBe("DI Yogyakarta");
    expect(getProvinceForCity("Manokwari")).toBe("Papua Barat");
    expect(getProvinceForCity("Tanjungpinang")).toBe("Kepulauan Riau"); // no-space alias
  });
});

describe("aggregateByCity merging", () => {
  it("merges Tangsel + Tangerang Selatan + Tangerang Selafan into one bucket", async () => {
    const { aggregateByCity } = await import("./locationAggregator");
    const out = aggregateByCity([
      { name: "Andi", city: "Tangsel", province: "Banten" },
      { name: "Budi", city: "Tangerang Selatan", province: "Banten" },
      { name: "Cici", city: "Tangerang Selafan", province: "Banten" },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].count).toBe(3);
    expect(out[0].members.sort()).toEqual(["Andi", "Budi", "Cici"]);
  });

  it("merges DKI / Jakarta / Jkt into a single Jakarta umbrella bucket (sub-cities stay separate)", async () => {
    const { aggregateByCity } = await import("./locationAggregator");
    const out = aggregateByCity([
      { name: "A", city: "Jakarta", province: "DKI Jakarta" },
      { name: "B", city: "DKI", province: "DKI Jakarta" },
      { name: "C", city: "Jkt", province: "DKI Jakarta" },
      { name: "D", city: "Jakarta Selatan", province: "DKI Jakarta" },
      { name: "E", city: "Jaksel", province: "DKI Jakarta" },
    ]);
    expect(out).toHaveLength(2);
    const umbrella = out.find((c) => c.city === "Jakarta");
    const selatan = out.find((c) => c.city === "Jakarta Selatan");
    expect(umbrella?.count).toBe(3);
    expect(selatan?.count).toBe(2);
  });

  it("displays merged city in title case (canonical name, not user input)", async () => {
    const { aggregateByCity } = await import("./locationAggregator");
    const out = aggregateByCity([
      { name: "A", city: "tangsel", province: "Banten" },
      { name: "B", city: "TANGERANG SELATAN", province: "Banten" },
    ]);
    expect(out[0].city).toBe("Tangerang Selatan");
  });

  it("keeps unknown cities as separate buckets (no false merging)", async () => {
    const { aggregateByCity } = await import("./locationAggregator");
    const out = aggregateByCity([
      { name: "A", city: "Atlantis", province: "Unknown" },
      { name: "B", city: "Mordor", province: "Unknown" },
    ]);
    expect(out).toHaveLength(2);
  });

  it("strips 'Kota ' / 'Kabupaten ' admin prefixes when merging", async () => {
    const { aggregateByCity } = await import("./locationAggregator");
    const out = aggregateByCity([
      { name: "A", city: "Kota Bandung", province: "Jawa Barat" },
      { name: "B", city: "Bandung", province: "Jawa Barat" },
      { name: "C", city: "Kabupaten Bandung", province: "Jawa Barat" },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].count).toBe(3);
  });
});

describe("rebucketCitiesByCanonicalKey", () => {
  it("adds safe coordinates to canonical aggregate rows that omit stored coordinates", async () => {
    const { rebucketCitiesByCanonicalKey } = await import("./locationAggregator");
    const out = rebucketCitiesByCanonicalKey([
      {
        city: "Bandung",
        province: "Jawa Barat",
        count: 3,
        members: [],
      } as never,
    ]);

    expect(out[0]).toMatchObject({
      city: "Bandung",
      lat: -6.9175,
      lng: 107.6191,
      resolved: true,
      approx: false,
    });
  });

  it("merges legacy CityData entries that resolve to the same canonical key", async () => {
    const { rebucketCitiesByCanonicalKey } = await import("./locationAggregator");
    const out = rebucketCitiesByCanonicalKey([
      {
        city: "Tangsel",
        province: "Banten",
        count: 2,
        lat: -6.2886,
        lng: 106.7186,
        members: ["A", "B"],
        resolved: true,
      },
      {
        city: "Tangerang Selafan",
        province: "Banten",
        count: 1,
        lat: -6.1781,
        lng: 106.63,
        members: ["C"],
        resolved: true,
      },
      {
        city: "Tangerang Selatan",
        province: "Banten",
        count: 3,
        lat: -6.2886,
        lng: 106.7186,
        members: ["D", "E", "F"],
        resolved: true,
      },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].city).toBe("Tangerang Selatan");
    expect(out[0].count).toBe(6);
    expect(out[0].members.sort()).toEqual(["A", "B", "C", "D", "E", "F"]);
  });

  it("keeps Jakarta umbrella + sub-cities as separate buckets (Jaksel != Jakarta)", async () => {
    const { rebucketCitiesByCanonicalKey } = await import("./locationAggregator");
    const out = rebucketCitiesByCanonicalKey([
      {
        city: "Jakarta",
        province: "DKI Jakarta",
        count: 5,
        lat: -6.2,
        lng: 106.8,
        members: ["a", "b", "c", "d", "e"],
        resolved: true,
      },
      {
        city: "Jaksel",
        province: "DKI Jakarta",
        count: 2,
        lat: 0,
        lng: 0,
        members: ["f", "g"],
        resolved: false,
      },
      {
        city: "Jakarta Selatan",
        province: "DKI Jakarta",
        count: 1,
        lat: -6.2615,
        lng: 106.8106,
        members: ["h"],
        resolved: true,
      },
    ]);
    expect(out).toHaveLength(2); // Jakarta + Jakarta Selatan
    const umbrella = out.find((c) => c.city === "Jakarta");
    const selatan = out.find((c) => c.city === "Jakarta Selatan");
    expect(umbrella?.count).toBe(5);
    expect(selatan?.count).toBe(3); // Jaksel + Jakarta Selatan
    expect(selatan?.resolved).toBe(true); // promoted from canonical entry
  });

  it("preserves singletons that don't have aliases (no false merges)", async () => {
    const { rebucketCitiesByCanonicalKey } = await import("./locationAggregator");
    const out = rebucketCitiesByCanonicalKey([
      {
        city: "Atlantis",
        province: "Unknown",
        count: 1,
        lat: 0,
        lng: 0,
        members: ["a"],
        resolved: false,
      },
      {
        city: "Mordor",
        province: "Unknown",
        count: 1,
        lat: 0,
        lng: 0,
        members: ["b"],
        resolved: false,
      },
    ]);
    expect(out).toHaveLength(2);
  });

  it("sorts result by count desc", async () => {
    const { rebucketCitiesByCanonicalKey } = await import("./locationAggregator");
    const out = rebucketCitiesByCanonicalKey([
      {
        city: "Bandung",
        province: "Jawa Barat",
        count: 1,
        lat: 0,
        lng: 0,
        members: ["x"],
        resolved: true,
      },
      {
        city: "Jakarta",
        province: "DKI Jakarta",
        count: 5,
        lat: 0,
        lng: 0,
        members: ["a", "b", "c", "d", "e"],
        resolved: true,
      },
    ]);
    expect(out[0].city).toBe("Jakarta");
    expect(out[1].city).toBe("Bandung");
  });

  it("promotes a real province label when one bucket has 'Unknown'", async () => {
    const { rebucketCitiesByCanonicalKey } = await import("./locationAggregator");
    const out = rebucketCitiesByCanonicalKey([
      {
        city: "tangsel",
        province: "Unknown",
        count: 1,
        lat: 0,
        lng: 0,
        members: ["x"],
        resolved: false,
      },
      {
        city: "Tangerang Selatan",
        province: "Banten",
        count: 2,
        lat: -6.2886,
        lng: 106.7186,
        members: ["a", "b"],
        resolved: true,
      },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].province).toBe("Banten");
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
