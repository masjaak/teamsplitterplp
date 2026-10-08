import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const profileSource = readFileSync(
  new URL("../features/profile/ProfilePage.tsx", import.meta.url),
  "utf8",
);
const profileStatusSource = readFileSync(
  new URL("../features/profile/ProfileStatusSections.tsx", import.meta.url),
  "utf8",
);
const stylesSource = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const mobileShellSource = readFileSync(
  new URL("../components/MobileShell.tsx", import.meta.url),
  "utf8",
);
const profileStyles = stylesSource.slice(
  stylesSource.indexOf("/* Profile dossier. */"),
  stylesSource.indexOf("/* Onboarding:"),
);

describe("profile responsive safeguards", () => {
  it("centers the mobile avatar from a full-width wrapper without button offsets", () => {
    const avatarStart = profileSource.indexOf('<div className="profile-v2-avatar">');
    const avatarEnd = profileSource.indexOf("</button>", avatarStart);
    const avatarMarkup = profileSource.slice(avatarStart, avatarEnd);
    const avatarButton = avatarMarkup.slice(
      avatarMarkup.indexOf("<button"),
      avatarMarkup.indexOf(">") + 1,
    );

    expect(avatarStart).toBeGreaterThanOrEqual(0);
    expect(profileSource).toContain('data-profile-avatar="true"');
    expect(avatarButton).not.toMatch(/\b(?:absolute|left-1\/2|-translate-x|translate-x|top-\d+)\b/);
    expect(profileStyles).toMatch(
      /\.profile-v2-avatar\s*\{[^}]*position: absolute;[^}]*inset-inline: 0;[^}]*display: flex;[^}]*justify-content: center;/,
    );
    const avatarButtonRule =
      profileStyles.match(/\.profile-v2-avatar > button\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(avatarButtonRule).toContain("width: auto;");
    expect(avatarButtonRule).not.toMatch(/left:|transform:/);
    expect(profileStyles).toMatch(
      /@media \(min-width: 1024px\) \{[\s\S]*?\.profile-v2-avatar\s*\{[^}]*position: static;[^}]*grid-column: 1;[^}]*grid-row: 1;[^}]*justify-content: flex-start;/,
    );
  });

  it("keeps the identity and long values inside the card", () => {
    expect(profileSource).toContain('className="profile-v2-identity-copy min-w-0 text-center"');
    expect(profileSource).toMatch(/className="mt-1 min-w-0 break-words text-xs/);
    expect(profileSource).toMatch(/className="mt-1 min-w-0 break-words text-\[11px\]/);
    expect(profileStyles).toContain("overflow-wrap: anywhere;");
    expect(profileStyles).toContain("max-width: 100%;");
    expect(profileStyles).toContain("-webkit-line-clamp: 2;");
  });

  it("keeps three frameless stats with their existing icons, values, and labels", () => {
    const statStart = profileStatusSource.indexOf("export function StatPill(");
    const statSource = profileStatusSource.slice(statStart);

    expect(profileSource.match(/<StatPill /g)).toHaveLength(3);
    expect(profileSource).toContain('icon={Crown} label="Rank"');
    expect(profileSource).toContain('icon={Shield} label="Role"');
    expect(profileSource).toContain('icon={Calendar} label="Join"');
    expect(statSource).toContain('data-profile-stat="true"');
    expect(statSource).toContain("<Icon");
    expect(statSource).toContain('className="min-w-0 truncate text-xs font-bold');
    expect(statSource).not.toMatch(/\bborder\b|\bbg-[\w[]|rounded-(?:lg|xl|2xl)/);
    expect(profileStyles).toMatch(
      /\.profile-v2-stats\s*\{[^}]*display: grid;[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/,
    );
    expect(profileStyles).not.toMatch(/\.profile-v2-stats\s*\{[^}]*border(?:-top)?:/);
  });

  it("uses spacing between cards and fields instead of row dividers", () => {
    expect(profileStyles).toMatch(
      /\.profile-v2-detail-stage\s*\{[^}]*margin-top: 24px !important;/,
    );
    expect(profileStyles).not.toContain("border-bottom:");
    expect(profileStyles).not.toContain("border-top:");
    expect(profileStyles).toMatch(/\.profile-v2-actions\s*\{[^}]*margin-top: 22px;/);
  });

  it("keeps desktop identity, actions, stats, and details in deliberate grid tracks", () => {
    expect(profileStyles).toContain("grid-template-columns: 112px minmax(0, 1fr) auto;");
    expect(profileStyles).toContain("grid-template-columns: repeat(2, minmax(0, 1fr));");
    expect(profileStyles).toContain("grid-column: 1 / -1;");
  });

  it("preserves mobile bottom-nav clearance", () => {
    expect(mobileShellSource).toContain("pb-[calc(5.5rem+env(safe-area-inset-bottom))]");
    expect(mobileShellSource).toContain("fixed inset-x-0 bottom-0");
  });
});
