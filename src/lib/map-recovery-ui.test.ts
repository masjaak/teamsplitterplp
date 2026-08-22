import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/routes/map.tsx", "utf8");

describe("/map legacy route", () => {
  it("redirects to the canonical live Distribution Map", () => {
    expect(source).toContain('import { createFileRoute, Navigate } from "@tanstack/react-router";');
    expect(source).toContain('to: "/distribution-map"');
    expect(source).toContain("replace: true");
    expect(source).toContain("<Navigate {...MAP_LEGACY_NAVIGATION} />");
  });

  it("does not keep the retired Database Member projection", () => {
    expect(source).not.toContain("getMemberDistributionFromDatabase");
    expect(source).not.toContain("useQuery");
  });
});
