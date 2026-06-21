import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "..", "..");
const membersSrc = readFileSync(resolve(ROOT, "src/routes/members.tsx"), "utf-8");
const stylesSrc = readFileSync(resolve(ROOT, "src/styles.css"), "utf-8");

describe("/members UI controls", () => {
  it("keeps search text clear of the left search icon with a scoped padding rule", () => {
    expect(membersSrc).toContain("member-search-field");
    expect(membersSrc).toContain("<Search");

    const softInputIndex = stylesSrc.indexOf(".soft-input {");
    const memberSearchIndex = stylesSrc.indexOf(".member-search-field .soft-input");

    expect(softInputIndex).toBeGreaterThanOrEqual(0);
    expect(memberSearchIndex).toBeGreaterThan(softInputIndex);
    expect(stylesSrc).toMatch(
      /\.member-search-field \.soft-input\s*{[^}]*padding-left:\s*2\.75rem;/s,
    );
  });
});
