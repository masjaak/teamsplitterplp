import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "..", "..");
const membersSrc = readFileSync(resolve(ROOT, "src/routes/members.tsx"), "utf-8");
const memberCss = readFileSync(resolve(ROOT, "src/styles/member/merch-members.css"), "utf-8");

// /members is a frameless member route: V01.3 extension via plp-m-scope (docs/MEMBER-DESIGN-MAPPING.md).
describe("/members UI controls", () => {
  it("renders a Pen tertiary back button before the member database header", () => {
    expect(membersSrc).toContain('className="plp-m-scope');
    expect(membersSrc).toContain("members-back-button");
    expect(membersSrc).toContain("<ArrowLeft");
    expect(membersSrc).toContain("Kembali");
    expect(membersSrc.indexOf("members-back-button")).toBeLessThan(
      membersSrc.indexOf('<h1 className="plp-m-page-title">Database Member PLP</h1>'),
    );
  });

  it("labels every filter and keeps search text clear of the search icon", () => {
    expect(membersSrc).toContain("member-search-field");
    expect(membersSrc).toContain("<MagnifyingGlass");
    expect(membersSrc).toContain('htmlFor="members-search"');
    expect(membersSrc).toContain('htmlFor="members-role"');
    expect(membersSrc).toContain('htmlFor="members-province"');
    expect(memberCss).toMatch(/\.member-search-field input\s*{[^}]*padding-left:\s*44px;/s);
  });

  it("uses Phosphor icons only", () => {
    expect(membersSrc).not.toContain("lucide-react");
  });
});
