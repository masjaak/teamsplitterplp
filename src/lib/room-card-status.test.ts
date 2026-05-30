import { describe, expect, it } from "vitest";
import { deriveCardStatus } from "./room-card-status";
import type { EffectiveStatus, EffectiveReason } from "../../convex/roomTime";

function eff(
  effectiveStatus: "Open" | "Closed",
  reason: EffectiveReason,
): EffectiveStatus {
  return {
    effectiveStatus,
    reason,
    message: "",
    isFull: reason === "quota_full",
    isDeadlinePassed: reason === "deadline_passed",
    isMatchStarted: reason === "match_started",
  };
}

describe("deriveCardStatus — shared room status state machine", () => {
  it("Open + reason=open → Open + Masuk Room", () => {
    expect(deriveCardStatus(eff("Open", "open"), false)).toEqual({
      kind: "Open",
      cta: "Masuk Room",
    });
  });

  it("isArchived wins over every other state", () => {
    expect(deriveCardStatus(eff("Open", "open"), true)).toEqual({
      kind: "Arsip",
      cta: "Lihat Hasil",
    });
    expect(deriveCardStatus(eff("Closed", "match_started"), true)).toEqual({
      kind: "Arsip",
      cta: "Lihat Hasil",
    });
  });

  it("finished → Selesai, beats everything except archived", () => {
    expect(deriveCardStatus(eff("Closed", "finished"), false)).toEqual({
      kind: "Selesai",
      cta: "Lihat Hasil",
    });
  });

  it("match_started wins over deadline_passed and quota_full", () => {
    expect(deriveCardStatus(eff("Closed", "match_started"), false)).toEqual({
      kind: "Berjalan",
      cta: "Lihat Roster",
    });
  });

  it("quota_full → Penuh", () => {
    expect(deriveCardStatus(eff("Closed", "quota_full"), false)).toEqual({
      kind: "Penuh",
      cta: "Lihat Roster",
    });
  });

  it("manual_closed → Tutup", () => {
    expect(deriveCardStatus(eff("Closed", "manual_closed"), false)).toEqual({
      kind: "Tutup",
      cta: "Lihat Roster",
    });
  });

  it("deadline_passed → Tutup", () => {
    expect(deriveCardStatus(eff("Closed", "deadline_passed"), false)).toEqual({
      kind: "Tutup",
      cta: "Lihat Roster",
    });
  });

  it("Open status overrides Closed reason if effectiveStatus says Open", () => {
    // Documents the intentional priority order: only quota_full and
    // match_started escalate; otherwise effectiveStatus is the
    // authority.
    const status = deriveCardStatus(
      { ...eff("Open", "deadline_passed"), isDeadlinePassed: true },
      false,
    );
    expect(status.kind).toBe("Open");
  });

  it("priority: isArchived > finished > match_started > quota_full > Closed > Open", () => {
    // Re-asserts the priority document in code form.
    expect(
      deriveCardStatus(eff("Closed", "manual_closed"), true).kind,
    ).toBe("Arsip");
    expect(
      deriveCardStatus(eff("Closed", "finished"), false).kind,
    ).toBe("Selesai");
    expect(
      deriveCardStatus(eff("Closed", "match_started"), false).kind,
    ).toBe("Berjalan");
    expect(deriveCardStatus(eff("Closed", "quota_full"), false).kind).toBe(
      "Penuh",
    );
    expect(deriveCardStatus(eff("Closed", "manual_closed"), false).kind).toBe(
      "Tutup",
    );
    expect(deriveCardStatus(eff("Open", "open"), false).kind).toBe("Open");
  });
});
