import { describe, expect, it, vi, afterEach } from "vitest";
import { detectViewerTz, formatDeviceDateTime } from "./viewer-tz";

// Maps the browser's IANA timezone name to one of Indonesia's three
// regional labels (WIB / WITA / WIT). Returns null for any other zone
// so callers can gracefully fall back to the organizer's tz.

afterEach(() => {
  vi.restoreAllMocks();
});

function mockResolvedTz(tz: string | undefined) {
  // Replace globalThis.Intl with one whose DateTimeFormat returns the
  // given resolved timeZone. Tests stay deterministic regardless of
  // the runner's actual locale.
  const mock = {
    DateTimeFormat: () => ({
      resolvedOptions: () => ({ timeZone: tz }),
    }),
  };
  vi.stubGlobal("Intl", mock);
}

describe("detectViewerTz", () => {
  it("Asia/Jakarta → WIB", () => {
    mockResolvedTz("Asia/Jakarta");
    expect(detectViewerTz()).toBe("WIB");
  });

  it("Asia/Pontianak (still WIB region) → WIB", () => {
    mockResolvedTz("Asia/Pontianak");
    expect(detectViewerTz()).toBe("WIB");
  });

  it("Asia/Makassar → WITA", () => {
    mockResolvedTz("Asia/Makassar");
    expect(detectViewerTz()).toBe("WITA");
  });

  it("Asia/Ujung_Pandang (legacy alias) → WITA", () => {
    mockResolvedTz("Asia/Ujung_Pandang");
    expect(detectViewerTz()).toBe("WITA");
  });

  it("Asia/Jayapura → WIT", () => {
    mockResolvedTz("Asia/Jayapura");
    expect(detectViewerTz()).toBe("WIT");
  });

  it("Asia/Tokyo → null (unknown region)", () => {
    mockResolvedTz("Asia/Tokyo");
    expect(detectViewerTz()).toBeNull();
  });

  it("Europe/London → null", () => {
    mockResolvedTz("Europe/London");
    expect(detectViewerTz()).toBeNull();
  });

  it("undefined timeZone → null (defensive)", () => {
    mockResolvedTz(undefined);
    expect(detectViewerTz()).toBeNull();
  });

  it("Intl missing entirely → null (does not crash)", () => {
    vi.stubGlobal("Intl", undefined as never);
    expect(detectViewerTz()).toBeNull();
  });

  it("DateTimeFormat throws → null (defensive)", () => {
    vi.stubGlobal("Intl", {
      DateTimeFormat: () => {
        throw new Error("boom");
      },
    });
    expect(detectViewerTz()).toBeNull();
  });
});

describe("formatDeviceDateTime", () => {
  // Regression 2026-12-23: the room page showed one deadline as "08.16 WIB" in its header and
  // "09.16" without a zone in the registration card.
  it("always names the zone it is written in", () => {
    const text = formatDeviceDateTime("2026-12-25T01:16:00Z");
    expect(text).toMatch(/^2[45] Des 2026/);
    expect(text).toMatch(/\d{2}\.\d{2} \S+$/);
  });
  it("returns unreadable input unchanged", () => {
    expect(formatDeviceDateTime("besok malam")).toBe("besok malam");
  });
});
