import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/routes/map.tsx", "utf8");
const vercelConfig = JSON.parse(readFileSync("vercel.json", "utf8")) as {
  redirects?: Array<{ source?: string; destination?: string; permanent?: boolean }>;
};

const memberMapSource = readFileSync("src/features/member-map/MemberMapPage.tsx", "utf8");

describe("/map member route", () => {
  it("renders the member Map tab from the live aggregate (Pen 06 / Community Map)", () => {
    expect(source).toContain("component: MemberMapPage");
    expect(memberMapSource).toContain("anyApi.memberDirectory.getLiveMemberDistribution");
  });

  it("does not keep the retired Database Member projection", () => {
    expect(source + memberMapSource).not.toContain("getMemberDistributionFromDatabase");
  });

  it("never renders member identities, only city aggregates", () => {
    expect(memberMapSource).not.toMatch(/\.members\.(map|join)|city\.members/);
  });

  // /map is the member Map tab (Pen m8b3pW…); the old 308 to /distribution-map is gone.
  it("lets direct /map loads reach the member map tab", () => {
    expect(vercelConfig.redirects ?? []).not.toContainEqual(
      expect.objectContaining({ source: "/map" }),
    );
  });
});
