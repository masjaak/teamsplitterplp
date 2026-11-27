import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Player Passport — Pen s63DSv (390) / c61z6B (768) / S6r1I (1440); folio ITEeH/IJEaT.
const profileSource = readFileSync(
  new URL("../features/profile/ProfilePage.tsx", import.meta.url),
  "utf8",
);
const css = readFileSync(new URL("../styles/member-redesign.css", import.meta.url), "utf8");
const mobileShellSource = readFileSync(
  new URL("../components/MobileShell.tsx", import.meta.url),
  "utf8",
);

describe("profile responsive safeguards", () => {
  it("renders the folio with avatar, name, IGN line, status and three metadata values", () => {
    expect(profileSource).toContain('className="plp-m-folio"');
    expect(profileSource).toContain('data-profile-avatar="true"');
    expect(profileSource).toContain("<MemberStatusLine status={memberStatus} />");
    for (const label of ["<dt>Rank</dt>", "<dt>Role</dt>", "<dt>Bergabung</dt>"])
      expect(profileSource).toContain(label);
  });

  it("grows the avatar from 64px to 88px and the metadata to three columns at 768px", () => {
    expect(css).toMatch(/\.plp-m-folio-avatar-img \{[^}]*width: 64px;[^}]*height: 64px;/);
    expect(css).toMatch(/min-width: 768px[\s\S]*\.plp-m-folio-avatar-img \{[^}]*width: 88px;/);
    expect(css).toMatch(
      /\.plp-m-folio-meta \{\s*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/,
    );
  });

  it("wraps long names and values instead of overflowing the folio", () => {
    expect(css).toMatch(/\.plp-m-folio-name \{[^}]*overflow-wrap: anywhere;/);
    expect(css).toMatch(/\.plp-m-field dd \{[^}]*overflow-wrap: anywhere;/);
  });

  it("puts the private account panel in a 360px column from 1024px", () => {
    expect(css).toMatch(/\.plp-m-private \{\s*flex: 0 0 360px;/);
  });

  it("preserves mobile bottom-nav clearance", () => {
    expect(mobileShellSource).toContain("pb-[calc(5.5rem+env(safe-area-inset-bottom))]");
    expect(mobileShellSource).toContain("fixed inset-x-0 bottom-0");
  });
});
