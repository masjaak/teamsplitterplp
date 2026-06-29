import { describe, it, expect } from "vitest";
import {
  formatDateForCalendar,
  resolveEndAt,
  buildGoogleCalendarUrl,
  buildIcsContent,
  DEFAULT_DURATION_MS,
} from "./calendar";

// 2025-12-01 14:00:00 UTC
const SAMPLE_START_MS = Date.UTC(2025, 11, 1, 14, 0, 0);

describe("formatDateForCalendar", () => {
  it("formats UTC timestamps as YYYYMMDDTHHMMSSZ", () => {
    expect(formatDateForCalendar(SAMPLE_START_MS)).toBe("20251201T140000Z");
  });

  it("zero-pads single digits", () => {
    // 2025-01-05 03:07:09 UTC
    const ms = Date.UTC(2025, 0, 5, 3, 7, 9);
    expect(formatDateForCalendar(ms)).toBe("20250105T030709Z");
  });

  it("handles end-of-year midnight rollover", () => {
    const ms = Date.UTC(2025, 11, 31, 23, 59, 59);
    expect(formatDateForCalendar(ms)).toBe("20251231T235959Z");
  });
});

describe("resolveEndAt", () => {
  it("returns explicit endAt when provided", () => {
    const e = {
      title: "x",
      startAt: SAMPLE_START_MS,
      endAt: SAMPLE_START_MS + 60 * 60 * 1000,
    };
    expect(resolveEndAt(e)).toBe(SAMPLE_START_MS + 60 * 60 * 1000);
  });

  it("falls back to start + DEFAULT_DURATION_MS when undefined", () => {
    const e = { title: "x", startAt: SAMPLE_START_MS };
    expect(resolveEndAt(e)).toBe(SAMPLE_START_MS + DEFAULT_DURATION_MS);
  });
});

describe("buildGoogleCalendarUrl", () => {
  it("builds a TEMPLATE URL with title + dates", () => {
    const url = buildGoogleCalendarUrl({
      title: "PLP Mabar Season 3",
      startAt: SAMPLE_START_MS,
      endAt: SAMPLE_START_MS + 4 * 60 * 60 * 1000,
    });
    expect(url).toContain("https://calendar.google.com/calendar/render?");
    expect(url).toContain("action=TEMPLATE");
    expect(url).toContain("text=PLP+Mabar+Season+3");
    expect(url).toContain("dates=20251201T140000Z%2F20251201T180000Z");
  });

  it("includes optional details + location when present", () => {
    const url = buildGoogleCalendarUrl({
      title: "Mabar",
      startAt: SAMPLE_START_MS,
      description: "Discord room",
      location: "Discord PLP",
    });
    expect(url).toContain("details=Discord+room");
    expect(url).toContain("location=Discord+PLP");
  });

  it("encodes special characters", () => {
    const url = buildGoogleCalendarUrl({
      title: "Mabar & Push Rank",
      startAt: SAMPLE_START_MS,
    });
    expect(url).toContain("text=Mabar+%26+Push+Rank");
  });

  it("uses default 4-hour duration when endAt omitted", () => {
    const url = buildGoogleCalendarUrl({
      title: "x",
      startAt: SAMPLE_START_MS,
    });
    expect(url).toContain("dates=20251201T140000Z%2F20251201T180000Z");
  });
});

describe("buildIcsContent", () => {
  it("contains required VCALENDAR + VEVENT scaffold", () => {
    const ics = buildIcsContent({
      title: "Mabar",
      startAt: SAMPLE_START_MS,
    });
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("VERSION:2.0");
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("END:VEVENT");
    expect(ics).toContain("END:VCALENDAR");
    expect(ics).toContain("DTSTART:20251201T140000Z");
    expect(ics).toContain("SUMMARY:Mabar");
  });

  it("uses CRLF line endings (RFC 5545)", () => {
    const ics = buildIcsContent({
      title: "Mabar",
      startAt: SAMPLE_START_MS,
    });
    expect(ics).toContain("\r\n");
    expect(ics.endsWith("\r\n")).toBe(true);
  });

  it("escapes special characters in TEXT fields", () => {
    const ics = buildIcsContent({
      title: "Mabar; Push, Rank",
      startAt: SAMPLE_START_MS,
      description: "Line1\nLine2",
    });
    expect(ics).toContain("SUMMARY:Mabar\\; Push\\, Rank");
    expect(ics).toContain("DESCRIPTION:Line1\\nLine2");
  });

  it("uses default 4-hour duration when endAt omitted", () => {
    const ics = buildIcsContent({
      title: "x",
      startAt: SAMPLE_START_MS,
    });
    expect(ics).toContain("DTSTART:20251201T140000Z");
    expect(ics).toContain("DTEND:20251201T180000Z");
  });

  it("uses provided UID when given (idempotent imports)", () => {
    const ics = buildIcsContent(
      { title: "x", startAt: SAMPLE_START_MS },
      { uid: "custom-uid-123" },
    );
    expect(ics).toContain("UID:custom-uid-123");
  });

  it("auto-generates a stable default UID from start + title", () => {
    const ics = buildIcsContent({
      title: "PLP Mabar",
      startAt: SAMPLE_START_MS,
    });
    expect(ics).toContain("UID:plp-");
    expect(ics).toContain("@pakloginpak");
  });
});
