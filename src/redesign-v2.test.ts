import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const landing = read("src/features/landing/LandingPage.tsx");
const home = read("src/components/HomeTab.tsx");
const shell = read("src/components/MobileShell.tsx");
const schedule = read("src/routes/jadwal.tsx");
const room = read("src/routes/room.$roomCode.tsx");
const map = read("src/routes/distribution-map.tsx");
const history = read("src/routes/history.tsx");
const profile = read("src/routes/profile.tsx");
const onboarding = read("src/routes/complete-profile.tsx");
const styles = read("src/styles.css");

describe("PLP V2 structural redesign contract", () => {
  it("recomposes the public landing into product stages", () => {
    for (const marker of [
      "landing-v2-command-field",
      "landing-v2-pulse-stage",
      "landing-v2-event-stage",
      "landing-v2-feature-atlas",
      "landing-v2-map-stage",
      "landing-v2-merch-stage",
      "landing-v2-archive-stage",
    ]) {
      expect(landing).toContain(marker);
    }
    expect(landing).toContain('data-landing-v2-structure="true"');
    expect(landing).toContain("listUpcomingEventPublic");
    expect(landing).toContain("<LandingDistributionMap");
    expect(landing).toContain("featuredProduct");
  });

  it("recomposes the authenticated product surfaces instead of only recoloring them", () => {
    for (const [source, markers] of [
      [home, ["member-v2-command", "member-v2-pulse", "member-v2-feature-rail"]],
      [shell, ["plp-v2-header", "plp-v2-mobile-nav"]],
      [schedule, ["schedule-v2-board", "schedule-v2-featured-room"]],
      [room, ["room-v2-stage", "room-v2-registration", "room-v2-evidence"]],
      [map, ["map-v2-stage", "map-v2-data-strip"]],
      [history, ["history-v2-archive", "history-v2-tabs"]],
      [profile, ["profile-v2-dossier", "profile-v2-identity"]],
      [onboarding, ["onboarding-v2-flow", "onboarding-v2-context"]],
    ] as const) {
      for (const marker of markers) expect(source).toContain(marker);
    }
  });

  it("uses PLP identity tokens and restrained display sizing", () => {
    expect(styles).toContain("--plp-v2-paper: #f4f1e9");
    expect(styles).toContain("--plp-v2-navy: #111827");
    expect(styles).toContain("--plp-v2-gold: #c99b45");
    expect(styles).toContain("--plp-v2-red: #c8473d");
    expect(styles).toContain("--plp-v2-hero-size: clamp(2rem, 4vw, 2.75rem)");
    expect(styles).toContain("@media (prefers-reduced-motion: reduce)");
  });
});
