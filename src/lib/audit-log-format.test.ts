import { describe, expect, it } from "vitest";
import { formatAuditLine, type AuditLogRow } from "./audit-log-format";

// Pretty-print a single audit log entry for the admin panel:
//   "21.34 · Reza · Promote Cadangan · AquaAir → Ronda Midlane"
//
// Pure / deterministic / no I/O. The time portion is rendered
// against a viewer timezone (defaults to WIB so the audit panel
// reads consistently regardless of the operator's device tz).

function row(over: Partial<AuditLogRow> = {}): AuditLogRow {
  return {
    _id: "log-1",
    roomId: "room-1",
    action: "team.split",
    actorLabel: "Admin",
    createdAt: 0,
    ...over,
  };
}

describe("formatAuditLine", () => {
  // 21:34 WIB === 14:34 UTC
  const wibAt2134 = new Date("2026-05-25T14:34:00Z").getTime();

  it("renders time · actor · human-readable action", () => {
    const out = formatAuditLine(
      row({ createdAt: wibAt2134, actorLabel: "Reza", action: "team.split" }),
    );
    expect(out).toBe("21.34 · Reza · Split Team");
  });

  it("appends target label when present", () => {
    const out = formatAuditLine(
      row({
        createdAt: wibAt2134,
        actorLabel: "Reza",
        action: "player.promote",
        targetLabel: "AquaAir → Ronda Midlane",
      }),
    );
    expect(out).toBe(
      "21.34 · Reza · Promote Cadangan · AquaAir → Ronda Midlane",
    );
  });

  it("falls back to ADMIN_LABEL_DEFAULT when actor is empty", () => {
    const out = formatAuditLine(
      row({ createdAt: wibAt2134, actorLabel: "", action: "team.reset" }),
    );
    expect(out).toBe("21.34 · Admin · Reset Teams");
  });

  it("renders unknown action codes verbatim with first-letter case", () => {
    const out = formatAuditLine(
      row({
        createdAt: wibAt2134,
        actorLabel: "Reza",
        action: "weird.unknown_code",
      }),
    );
    // Defensive — never blow up, always show the raw key.
    expect(out).toContain("Reza");
    expect(out).toContain("weird.unknown_code");
  });

  it("0 createdAt → still renders without throwing (epoch fallback)", () => {
    expect(() => formatAuditLine(row({ createdAt: 0 }))).not.toThrow();
  });

  it("each known action key has a stable Indonesian label", () => {
    const at = wibAt2134;
    const labels: Record<string, string> = {
      "room.create": "Buat Room",
      "team.split": "Split Team",
      "team.regenerate": "Acak Ulang Team",
      "team.reset": "Reset Teams",
      "player.status": "Ubah Status Player",
      "player.promote": "Promote Cadangan",
      "player.delete": "Hapus Player",
      "player.invalidate": "Mark Invalid",
      "player.restore_valid": "Mark Valid",
      "player.edit": "Edit Player",
      "match.result": "Update Hasil Match",
      "match.reset": "Reset Hasil Match",
      "match.mvp_set": "Set MVP",
      "match.mvp_clear": "Clear MVP",
    };
    for (const [action, label] of Object.entries(labels)) {
      const out = formatAuditLine(row({ createdAt: at, action }));
      expect(out).toContain(label);
    }
  });
});
