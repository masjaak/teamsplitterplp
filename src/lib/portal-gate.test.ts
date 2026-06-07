import { describe, it, expect } from "vitest";
import {
  derivePortalGateState,
  PORTAL_DEFAULT_TITLE,
  PORTAL_DEFAULT_SUBTITLE,
  type PortalSettingsLike,
  type PortalRoute,
} from "./portal-gate";

const OPEN: PortalSettingsLike = { portalStatus: "open" };
const MAINT: PortalSettingsLike = {
  portalStatus: "maintenance",
  portalMessage: "Lagi olah data S2",
  portalSubtext: "Bapak admin lagi nyusun bracket, balik 5 menit lagi ya",
};

describe("derivePortalGateState — admin always pass-through", () => {
  it.each<PortalRoute>(["admin", "admin-sub"])(
    "admin route always returns gated:false even in maintenance: %s",
    (route) => {
      expect(derivePortalGateState(MAINT, route)).toEqual({ gated: false });
    },
  );
});

describe("derivePortalGateState — public read-only routes always open", () => {
  it.each<PortalRoute>(["bracket-public", "distribution-map", "team-detail"])(
    "stays open even when portal in maintenance: %s",
    (route) => {
      expect(derivePortalGateState(MAINT, route)).toEqual({ gated: false });
    },
  );

  it.each<PortalRoute>(["bracket-public", "distribution-map", "team-detail"])(
    "obviously open when portal is open: %s",
    (route) => {
      expect(derivePortalGateState(OPEN, route)).toEqual({ gated: false });
    },
  );
});

describe("derivePortalGateState — homepage + room-register gate behavior", () => {
  it.each<PortalRoute>(["homepage", "room-register"])(
    "open when settings.portalStatus is 'open': %s",
    (route) => {
      expect(derivePortalGateState(OPEN, route)).toEqual({ gated: false });
    },
  );

  it.each<PortalRoute>(["homepage", "room-register"])(
    "gated when settings.portalStatus is 'maintenance': %s",
    (route) => {
      const r = derivePortalGateState(MAINT, route);
      expect(r.gated).toBe(true);
      if (r.gated) {
        expect(r.title).toBe("Lagi olah data S2");
        expect(r.subtitle).toBe(
          "Bapak admin lagi nyusun bracket, balik 5 menit lagi ya",
        );
      }
    },
  );

  it("falls back to defaults when message/subtext are missing", () => {
    const r = derivePortalGateState(
      { portalStatus: "maintenance" },
      "homepage",
    );
    expect(r.gated).toBe(true);
    if (r.gated) {
      expect(r.title).toBe(PORTAL_DEFAULT_TITLE);
      expect(r.subtitle).toBe(PORTAL_DEFAULT_SUBTITLE);
    }
  });

  it("falls back to defaults when message/subtext are blank strings", () => {
    const r = derivePortalGateState(
      {
        portalStatus: "maintenance",
        portalMessage: "   ",
        portalSubtext: "",
      },
      "homepage",
    );
    expect(r.gated).toBe(true);
    if (r.gated) {
      expect(r.title).toBe(PORTAL_DEFAULT_TITLE);
      expect(r.subtitle).toBe(PORTAL_DEFAULT_SUBTITLE);
    }
  });
});

describe("derivePortalGateState — defensive defaults", () => {
  it("treats null settings as open (legacy installs / first boot)", () => {
    expect(derivePortalGateState(null, "homepage")).toEqual({ gated: false });
  });

  it("treats undefined portalStatus as open (legacy rows)", () => {
    expect(derivePortalGateState({}, "homepage")).toEqual({ gated: false });
  });

  it("treats unknown portalStatus value as open (forward-compat)", () => {
    expect(
      derivePortalGateState({ portalStatus: "future-state" }, "homepage"),
    ).toEqual({ gated: false });
  });

  it("trims whitespace in custom message/subtitle", () => {
    const r = derivePortalGateState(
      {
        portalStatus: "maintenance",
        portalMessage: "  Lagi pak Setup pak  ",
        portalSubtext: "  Sabar ya bos  ",
      },
      "homepage",
    );
    expect(r.gated).toBe(true);
    if (r.gated) {
      expect(r.title).toBe("Lagi pak Setup pak");
      expect(r.subtitle).toBe("Sabar ya bos");
    }
  });
});

describe("isPortalMaintenance — server-side defense in depth helper", () => {
  it("re-exports a boolean check used by submit guards", async () => {
    const { isPortalMaintenance } = await import("./portal-gate");
    expect(isPortalMaintenance({ portalStatus: "maintenance" })).toBe(true);
    expect(isPortalMaintenance({ portalStatus: "open" })).toBe(false);
    expect(isPortalMaintenance(null)).toBe(false);
    expect(isPortalMaintenance({})).toBe(false);
  });
});
