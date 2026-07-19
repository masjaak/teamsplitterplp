import { describe, expect, it } from "vitest";
import {
  formatHistoryDateWib,
  formatNotificationDateTimeWib,
  HISTORY_TIME_ZONE,
} from "./history-date";

describe("History WIB formatter", () => {
  it("uses the Indonesian locale and Asia/Jakarta timezone", () => {
    expect(HISTORY_TIME_ZONE).toBe("Asia/Jakarta");
    expect(formatHistoryDateWib(Date.parse("2026-07-18T17:30:00Z"))).toBe("19 Jul 2026");
  });

  it("handles UTC and WIB midnight boundaries", () => {
    expect(formatHistoryDateWib(Date.parse("2026-07-18T16:59:59Z"))).toBe("18 Jul 2026");
    expect(formatHistoryDateWib(Date.parse("2026-07-18T17:00:00Z"))).toBe("19 Jul 2026");
    expect(formatHistoryDateWib(Date.parse("2026-07-19T00:00:00Z"))).toBe("19 Jul 2026");
  });

  it.each([undefined, null, Number.NaN, Number.POSITIVE_INFINITY])(
    "returns a safe fallback for %s",
    (value) => expect(formatHistoryDateWib(value)).toBe(""),
  );

  it("formats the same timestamp deterministically for tournament and match rows", () => {
    const timestamp = Date.parse("2026-12-31T18:00:00Z");
    expect([formatHistoryDateWib(timestamp), formatHistoryDateWib(timestamp)]).toEqual([
      "1 Jan 2027",
      "1 Jan 2027",
    ]);
  });
});

describe("Notification WIB formatter", () => {
  it("includes a deterministic WIB time", () => {
    expect(formatNotificationDateTimeWib(Date.parse("2026-07-18T17:30:00Z"))).toBe(
      "19 Jul 2026, 00.30 WIB",
    );
  });

  it("uses a safe fallback for invalid values", () => {
    expect(formatNotificationDateTimeWib(Number.NaN)).toBe("Waktu tidak tersedia");
  });
});
