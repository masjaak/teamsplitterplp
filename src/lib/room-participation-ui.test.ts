import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  new URL("../features/tournament-participation/TournamentParticipationCard.tsx", import.meta.url),
  "utf8",
);

describe("Room participation mutation UX", () => {
  it("guards join, switch, edit, and leave before React can render the pending state", () => {
    expect(source).toContain("const busyRef = useRef(false)");
    expect(source.match(/busyRef\.current = true/g)).toHaveLength(3);
    expect(source.match(/busyRef\.current = false/g)).toHaveLength(3);
    expect(source.match(/busyRef\.current\) return/g)).toHaveLength(3);
    expect(source).toContain("!confirm(");
    expect(source).toContain("busyRef.current ||");
    expect(source).toContain("expectedActive: participationView.participant.isValid");
    expect(source.match(/\.\.\.lifecycleExpectation/g)).toHaveLength(2);
  });

  it("disables member choices only while saving and clears party-only UI state after solo commit", () => {
    expect(source).toContain("disabled={busy !== null}");
    expect(source).toContain('m.joinedThisTournament ? " · sudah ikut" : " · prefer"');
    expect(source).toContain("setSelected([])");
  });

  it("gates party registration on team mode and the effective room toggle", () => {
    expect(source).toMatch(
      /teamJoinAllowed\s*=\s*participationView\.tournamentMode === "team"\s*&&\s*participationView\.teamJoinEnabled === true/,
    );
    expect(source).toContain("{teamJoinAllowed && (");
  });

  it("shows waiting for a tournament team when only a legacy room team exists", () => {
    expect(source).toContain("participationView.legacyRoomTeamLocked");
    expect(source).toContain("Menunggu pembagian tim dari admin.");
  });

  it("shows the persisted tournament role beside each assigned roster member", () => {
    expect(source).toContain("member.assignedRole");
    expect(source).toContain("Role belum tersedia");
  });

  it("treats selected teammates as preferences and lets each member register separately", () => {
    expect(source).not.toContain("const unavailable = m.joinedThisTournament === true && !active");
    expect(source).toContain("disabled={busy !== null}");
    expect(source).toContain("Pilihan ini tidak mendaftarkan mereka otomatis");
  });
});
