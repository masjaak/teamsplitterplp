import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("../routes/room.$roomCode.tsx", import.meta.url), "utf8");

describe("Room participation mutation UX", () => {
  it("guards join, switch, edit, and leave before React can render the pending state", () => {
    expect(source).toContain("const busyRef = useRef(false)");
    expect(source.match(/busyRef\.current = true/g)).toHaveLength(3);
    expect(source.match(/busyRef\.current = false/g)).toHaveLength(3);
    expect(source.match(/busyRef\.current\) return/g)).toHaveLength(3);
    expect(source).toContain("busyRef.current ||");
    expect(source).toContain("expectedActive: participationView.participant.isValid");
    expect(source.match(/\.\.\.lifecycleExpectation/g)).toHaveLength(2);
  });

  it("keeps conflicting member choices disabled and clears party-only UI state after solo commit", () => {
    expect(source).toContain("disabled={busy !== null || unavailable}");
    expect(source).toContain("const unavailable = m.joinedThisTournament === true && !active");
    expect(source).toContain("setSelected([])");
  });
});
