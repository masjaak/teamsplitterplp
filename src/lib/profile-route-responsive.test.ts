import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const profileSource = readFileSync(new URL("../routes/profile.tsx", import.meta.url), "utf8");
const stylesSource = readFileSync(new URL("../styles.css", import.meta.url), "utf8");

describe("profile responsive safeguards", () => {
  it("keeps long profile values and stat content inside mobile cards", () => {
    expect(profileSource).toContain("min-w-0 break-words");
    expect(profileSource).toContain("min-w-0 truncate");
  });

  it("uses a real containing block for mobile avatar centering", () => {
    expect(profileSource).toContain('className="profile-v2-identity-copy min-w-0 text-center"');
    expect(profileSource).toContain('className="profile-v2-actions"');
    expect(profileSource).toContain('className="profile-v2-stats mt-5 grid grid-cols-3 gap-2"');
    expect(stylesSource).toMatch(
      /\.profile-v2-identity > button \{[\s\S]*?display: flex;[\s\S]*?width: 100%;[\s\S]*?justify-content: center;/,
    );
  });

  it("keeps desktop identity, actions, stats, and details in deliberate grid tracks", () => {
    expect(stylesSource).toContain("grid-template-columns: 112px minmax(0, 1fr) auto;");
    expect(stylesSource).toContain("grid-template-columns: repeat(2, minmax(0, 1fr));");
    expect(stylesSource).toContain("grid-column: 1 / -1;");
  });
});
