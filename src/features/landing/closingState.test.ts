import { describe, expect, it } from "vitest";

const runtimeUrl = new URL(
  "../../../public/assets/plp-hall/runtime/scene-state.mjs",
  import.meta.url,
);
const { closingState, heroProgress } = await import(runtimeUrl.href);

describe("approved Hero scroll progress", () => {
  it("pins for the authored distance and reserves one viewport for the native exit", () => {
    const top = 100;
    const pinnedTravel = 1890;
    const viewport = 900;

    expect(heroProgress(top, top, pinnedTravel, viewport)).toBe(0);
    expect(heroProgress(top + pinnedTravel / 2, top, pinnedTravel, viewport)).toBe(0.45);
    expect(heroProgress(top + pinnedTravel, top, pinnedTravel, viewport)).toBe(0.9);
    expect(
      heroProgress(top + pinnedTravel + viewport / 2, top, pinnedTravel, viewport),
    ).toBeCloseTo(0.95);
    expect(heroProgress(top + pinnedTravel + viewport, top, pinnedTravel, viewport)).toBe(1);
  });
});

describe("approved V06.1 closing timeline", () => {
  const stages = [
    [0.05, "C0"],
    [0.2, "C1"],
    [0.5, "C2"],
    [0.7, "C3"],
    [0.85, "C4"],
    [0.96, "C5"],
  ] as const;

  it.each(stages)("maps progress %s to the approved stage %s", (progress, stage) => {
    expect(closingState(progress, 1440, 900, 2200).state).toBe(stage);
  });

  it("moves the statement out before the symbol and yellow takeover finish", () => {
    const intro = closingState(0.2, 1440, 900, 2200);
    const symbol = closingState(0.5, 1440, 900, 2200);
    const takeover = closingState(0.7, 1440, 900, 2200);
    const finish = closingState(1, 1440, 900, 2200);

    expect(symbol.textX).toBeLessThan(intro.textX);
    expect(intro.circleScale).toBe(0);
    expect(takeover.circleScale).toBeGreaterThan(0);
    expect(takeover.finalOpacity).toBeLessThan(1);
    expect(finish.finalOpacity).toBe(1);
    expect(finish.finalY).toBe(0);
  });

  it("reveals the compact Footer only after the final invitation arrives", () => {
    const invitation = closingState(0.9, 1440, 900, 2200);
    const footer = closingState(0.96, 1440, 900, 2200);
    const finish = closingState(1, 1440, 900, 2200);

    expect(invitation.footerOpacity).toBe(0);
    expect(footer.footerOpacity).toBeGreaterThan(0);
    expect(finish.footerOpacity).toBe(1);
    expect(finish.footerY).toBe(0);
  });
});
