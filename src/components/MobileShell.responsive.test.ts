import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const shellSource = readFileSync(new URL("./MobileShell.tsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../styles.css", import.meta.url), "utf8");

const RESPONSIVE_STATES = [
  { name: "mobile", media: "max-width: 1023px", desktopNav: "none", mobileNav: "block" },
  { name: "desktop", media: "min-width: 1024px", desktopNav: "flex", mobileNav: "none" },
] as const;

describe("Apps shell responsive contract", () => {
  it.each(RESPONSIVE_STATES)(
    "$name owns one explicit navigation state",
    ({ media, desktopNav, mobileNav }) => {
      expect(shellSource).toContain('className="plp-app-shell"');
      expect(styles).toContain(`@media (${media})`);
      expect(styles).toContain(`.plp-app-shell .plp-desktop-nav`);
      expect(styles).toContain(`.plp-app-shell .plp-mobile-nav`);
      expect(styles).toContain(`display: ${desktopNav}`);
      if (mobileNav === "none") expect(styles).toContain("display: none !important");
    },
  );

  it("keeps logo sizing owned by the Apps shell instead of a shared image rule", () => {
    expect(styles).toMatch(
      /\.plp-app-shell\s+\.plp-app-brand img\s*\{[^}]*width:\s*30px;[^}]*height:\s*30px;[^}]*max-width:\s*100%;[^}]*max-height:\s*100%;/s,
    );
  });

  it("keeps header actions and route content in the shell layout contract", () => {
    expect(shellSource).toContain("plp-app-header-actions");
    expect(styles).toContain(".plp-app-shell .plp-app-header-actions");
    expect(styles).toContain(".plp-app-shell .plp-app-content");
  });
});
