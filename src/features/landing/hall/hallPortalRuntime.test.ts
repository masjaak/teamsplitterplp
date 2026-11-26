/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import { getHallPortalLayout, mountHallPortal } from "./hallPortalRuntime";

afterEach(() => {
  document.body.replaceChildren();
});

describe("Hero pointer ownership during the Portal overlap", () => {
  it("reserves the same scene timeline during loading, readiness, failure and short viewports", () => {
    for (const height of [600, 900]) {
      for (const state of ["poster", "loading", "preparing", "ready", "fallback"]) {
        for (const pastHero of [false, true]) {
          expect(getHallPortalLayout(false, height, state, pastHero)).toEqual({
            reserved: true,
            enabled: true,
          });
        }
      }
    }
  });

  it("lets Hero CTAs receive input before the clipped destination is interactive", () => {
    Object.defineProperties(window, {
      innerHeight: { configurable: true, value: 900 },
      innerWidth: { configurable: true, value: 1440 },
      scrollY: { configurable: true, value: 0 },
    });

    const hero = document.createElement("section");
    const sticky = document.createElement("div");
    sticky.className = "hero-sticky";
    hero.append(sticky);
    Object.defineProperty(hero, "offsetHeight", { configurable: true, value: 900 });
    hero.getBoundingClientRect = () => ({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 1440,
      bottom: 900,
      width: 1440,
      height: 900,
      toJSON: () => ({}),
    });

    const track = document.createElement("div");
    const activity = document.createElement("section");
    const world = document.createElement("div");
    activity.append(document.createElement("h2"));
    world.dataset.webgl = "ready";
    document.body.append(hero, track, activity, world);

    const portal = mountHallPortal({
      hero,
      track,
      activity,
      world,
      reduced: () => false,
    });
    portal.measure();
    portal.render(0);

    expect(track.dataset.enabled).toBe("true");
    expect(track.style.pointerEvents).toBe("none");
    expect(activity.style.pointerEvents).toBe("none");

    portal.render(675);
    expect(track.style.pointerEvents).toBe("auto");

    portal.dispose();
    expect(track.style.pointerEvents).toBe("");
  });
});
