import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const styles = readFileSync(new URL("./styles.css", import.meta.url), "utf8");
const publicStyles = readFileSync(
  new URL("./features/landing/publicLanding.css", import.meta.url),
  "utf8",
);
const mobileShell = readFileSync(new URL("./components/MobileShell.tsx", import.meta.url), "utf8");

describe("PLP / AFTER HOURS visual contract", () => {
  it("uses warm semantic tokens without a runtime font import", () => {
    expect(styles).toContain("--background: #f3f2ec;");
    expect(styles).toContain("--surface: #faf9f5;");
    expect(styles).toContain("--surface-elevated: #ffffff;");
    expect(styles).toContain("--ink: #121317;");
    expect(styles).toContain("--ink-secondary: #60636a;");
    expect(styles).toContain("--ink-muted: #8a8d92;");
    expect(styles).toContain("--accent: #cbef3a;");
    expect(styles).not.toContain("fonts.googleapis.com");
  });

  it("keeps display type restrained across landing and app surfaces", () => {
    expect(publicStyles).toContain("--plp-public-display:");
    expect(publicStyles).toContain(".plp-hero-line");
    expect(publicStyles).not.toContain("clamp(4rem, 7vw, 6rem)");
    expect(publicStyles).not.toContain("clamp(2.625rem, 5vw, 4.5rem)");
  });

  it("keeps surfaces quiet and the app shell responsive", () => {
    expect(styles).toContain(".plp-mobile-nav");
    expect(styles).toContain("box-shadow: none;");
    expect(styles).toContain("@media (prefers-reduced-motion: reduce)");
    expect(mobileShell).toContain('className="plp-mobile-nav');
    expect(mobileShell).toContain('className="plp-desktop-nav');
    expect(mobileShell).not.toContain("PLP / ONLINE"); // removed by member redesign (no Pen V01.3 frame)
  });
});
