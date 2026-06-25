import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./PublicLanding.tsx", import.meta.url), "utf8");

describe("PublicLanding content contract", () => {
  it("keeps the public landing focused on PLP onboarding and community value", () => {
    expect(source).toContain("PAK LOGIN PAK");
    expect(source).toContain("Komunitas MLBB bapak-bapak");
    expect(source).toContain("Mabar lebih gampang");
    expect(source).toContain("Turnamen Komunitas");
    expect(source).toContain("Cara Kerjanya");
    expect(source).toContain("Map Member");
  });

  it("keeps public visitor CTAs on existing routes", () => {
    expect(source).toContain('to="/sign-up"');
    expect(source).toContain('to="/sign-in"');
    expect(source).toContain('to="/jadwal"');
    expect(source).toContain('to="/map"');
    expect(source).toContain('to="/turnamen"');
  });
});
