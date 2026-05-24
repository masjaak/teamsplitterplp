import { describe, expect, it } from "vitest";
import { formatTimeInTz } from "./roomTime";

// Format an ISO datetime as "HH.MM <TZ>" in the requested Indonesian
// regional label. Used by the public room page to render the small
// "Waktu kamu" secondary line beneath the organizer's full schedule.
//
// Pure / deterministic / no Intl dependency (matches the rest of
// roomTime.ts which uses manual offset arithmetic for test
// reproducibility across CI environments).

describe("formatTimeInTz", () => {
  // 21:00 WIB === 14:00 UTC. Same absolute moment in every label:
  //   WIB  +07:00 → 21:00
  //   WITA +08:00 → 22:00
  //   WIT  +09:00 → 23:00
  const wibTime = "2026-05-24T14:00:00+00:00";

  it("formats 21:00 WIB as '21.00 WIB'", () => {
    expect(formatTimeInTz(wibTime, "WIB")).toBe("21.00 WIB");
  });

  it("converts to WITA: same moment, +1 hour label", () => {
    expect(formatTimeInTz(wibTime, "WITA")).toBe("22.00 WITA");
  });

  it("converts to WIT: same moment, +2 hours label", () => {
    expect(formatTimeInTz(wibTime, "WIT")).toBe("23.00 WIT");
  });

  // 21:00 WITA === 13:00 UTC.
  const witaTime = "2026-05-24T13:00:00+00:00";

  it("21:00 WITA displays as 20.00 WIB", () => {
    expect(formatTimeInTz(witaTime, "WIB")).toBe("20.00 WIB");
  });

  it("zero-pads minutes correctly (20:50 boundary)", () => {
    // 20:50 WIB
    const t = "2026-05-24T13:50:00+00:00";
    expect(formatTimeInTz(t, "WIB")).toBe("20.50 WIB");
    // → 21:50 WITA
    expect(formatTimeInTz(t, "WITA")).toBe("21.50 WITA");
  });

  it("returns empty string on bad ISO input (does not throw)", () => {
    expect(formatTimeInTz("", "WIB")).toBe("");
    expect(formatTimeInTz("not-a-date", "WIB")).toBe("");
  });

  it("unknown tzLabel falls back to WIB", () => {
    // Defensive: matches formatRoomSchedule's behavior.
    expect(formatTimeInTz(wibTime, "ZZZ" as never)).toBe("21.00 WIB");
    expect(formatTimeInTz(wibTime, undefined as never)).toBe("21.00 WIB");
  });

  it("midnight wraparound: 23:30 WIB → 01:30 WIT (next day, time-only)", () => {
    // 23:30 WIB === 16:30 UTC. WIT (+09:00) === 01:30 next day.
    const t = "2026-05-24T16:30:00+00:00";
    expect(formatTimeInTz(t, "WIB")).toBe("23.30 WIB");
    expect(formatTimeInTz(t, "WIT")).toBe("01.30 WIT");
  });
});
