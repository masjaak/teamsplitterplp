import { describe, it, expect } from "vitest";
import { formatRelativeTime } from "./relative-time";

describe("formatRelativeTime", () => {
  const NOW = Date.UTC(2026, 5, 11, 12, 0, 0); // 2026-06-11T12:00:00Z

  it("returns 'barusan' for sub-minute", () => {
    expect(formatRelativeTime(NOW - 30_000, NOW)).toBe("barusan");
  });

  it("formats minutes for sub-hour", () => {
    expect(formatRelativeTime(NOW - 5 * 60_000, NOW)).toBe("5 menit lalu");
    expect(formatRelativeTime(NOW - 59 * 60_000, NOW)).toBe("59 menit lalu");
  });

  it("formats hours for sub-day", () => {
    expect(formatRelativeTime(NOW - 60 * 60_000, NOW)).toBe("1 jam lalu");
    expect(formatRelativeTime(NOW - 23 * 60 * 60_000, NOW)).toBe(
      "23 jam lalu",
    );
  });

  it("formats days for sub-week", () => {
    expect(formatRelativeTime(NOW - 24 * 60 * 60_000, NOW)).toBe(
      "1 hari lalu",
    );
    expect(formatRelativeTime(NOW - 6 * 24 * 60 * 60_000, NOW)).toBe(
      "6 hari lalu",
    );
  });

  it("formats weeks for under 5 weeks", () => {
    expect(formatRelativeTime(NOW - 7 * 24 * 60 * 60_000, NOW)).toBe(
      "1 minggu lalu",
    );
    expect(formatRelativeTime(NOW - 4 * 7 * 24 * 60 * 60_000, NOW)).toBe(
      "4 minggu lalu",
    );
  });

  it("falls back to absolute date for >=5 weeks", () => {
    const out = formatRelativeTime(NOW - 5 * 7 * 24 * 60 * 60_000, NOW);
    expect(out).not.toContain("minggu lalu");
    expect(out.length).toBeGreaterThan(0);
  });

  it("treats future timestamps as 'barusan' (defensive)", () => {
    expect(formatRelativeTime(NOW + 1000, NOW)).toBe("barusan");
  });
});
