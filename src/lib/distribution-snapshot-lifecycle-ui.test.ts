import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const adminSource = readFileSync("src/routes/admin_.distribution.tsx", "utf8");
const publicSource = readFileSync("src/routes/distribution-map.tsx", "utf8");
const freshnessCard = readFileSync(
  "src/components/distribution-map/DatasetInfoCard.tsx",
  "utf8",
);

describe("distribution snapshot lifecycle UI", () => {
  it("generates a canonical draft and publishes it with separate admin actions", () => {
    expect(adminSource).toContain("generateSnapshot(");
    expect(adminSource).toContain("publishGeneratedSnapshot(");
    expect(adminSource).not.toContain("parseExcelFile");
    expect(adminSource).not.toContain("publishSnapshot(");
    expect(adminSource).not.toContain("deleteSnapshot(");
    expect(adminSource).not.toContain("activateSnapshot(");
  });

  it("shows the published freshness timestamp on the public map", () => {
    expect(publicSource).toContain("publishedAt={snapshot.publishedAt}");
    expect(freshnessCard).toContain("Data diperbarui pada");
    expect(freshnessCard).toContain('timeZone: "Asia/Jakarta"');
  });
});
