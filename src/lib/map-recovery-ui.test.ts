import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/routes/map.tsx", "utf8");

describe("/map local recovery", () => {
  it("keeps the Map shell outside the query child", () => {
    expect(source).toContain("function MapData");
    expect(source.indexOf("Penyebaran Member PLP")).toBeLessThan(
      source.indexOf("function MapData"),
    );
    expect(source).toContain("fallback={(retry) =>");
  });

  it("separates successful empty from query error and offers local retry", () => {
    expect(source).toContain("dist === undefined");
    expect(source).toContain("Belum ada data member aktif.");
    expect(source).toContain("Peta member belum berhasil dimuat.");
    expect(source).toContain("Data lokasi tidak berubah. Coba sambungkan kembali.");
    expect(source).not.toContain("window.location.reload()");
  });

  it("keeps the canonical aggregate query and performs no writes", () => {
    expect(source.match(/useQuery\(/g)).toHaveLength(1);
    expect(source).toContain("anyApi.memberDirectory.getMemberDistributionFromDatabase");
    expect(source).not.toContain("useMutation");
    expect(source).not.toContain("distributionSnapshots.generate");
    expect(source).not.toContain("distributionSnapshots.publishGenerated");
  });

  it("shows capped data as information, not error or empty", () => {
    expect(source).toContain("dist.capped &&");
    expect(source).toContain("Sebagian data member ditampilkan untuk menjaga performa.");
    expect(source.indexOf("dist.capped &&")).toBeGreaterThan(
      source.indexOf("dist.totalMembers === 0"),
    );
    expect(source).not.toContain("capped ? retry");
  });
});
