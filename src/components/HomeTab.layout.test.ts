import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const homeSource = readFileSync(new URL("./HomeTab.tsx", import.meta.url), "utf8");
const eventCardSource = readFileSync(
  new URL("./home/HomeUpcomingEventCard.tsx", import.meta.url),
  "utf8",
);
const styles = readFileSync(new URL("../styles.css", import.meta.url), "utf8");

describe("member Home layout contract", () => {
  it("owns the page frame separately from the shared public layout", () => {
    expect(homeSource).toContain("plp-home-page");
    expect(homeSource).toContain("plp-home-frame");
    expect(homeSource).toContain("space-y-6");
    expect(styles).toContain(".plp-home-page .plp-home-frame");
  });

  it("keeps artwork ratio and section rhythm responsive", () => {
    expect(homeSource).toContain("plp-home-hero");
    expect(homeSource).toContain("plp-home-upcoming");
    expect(homeSource).toContain("plp-home-greeting");
    expect(eventCardSource).toContain("plp-home-upcoming-card");
    expect(styles).toContain(".plp-home-hero");
    expect(styles).toContain(".plp-home-upcoming > div:first-child");
    expect(styles).toContain(".plp-home-greeting");
    expect(styles).toContain(".plp-home-upcoming-card");
  });
});
