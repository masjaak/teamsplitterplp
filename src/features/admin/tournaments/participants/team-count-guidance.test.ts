import { describe, expect, it } from "vitest";
import { teamCountGuidance } from "./team-count-guidance";

// Uneven counts are never silently dropped or padded; the admin gets the concrete fix.
describe("teamCountGuidance", () => {
  it("is null when eligible players fill the quota exactly", () => {
    expect(teamCountGuidance(40, 40, 5)).toBeNull();
  });
  it("explains a shortfall", () => {
    expect(teamCountGuidance(39, 40, 5)).toBe(
      "Kurang 1 pemain eligible untuk 8 team × 5. Promosikan pemain dari waiting list, lengkapi profil pendaftar, atau turunkan jumlah team di Pengaturan.",
    );
  });
  it("explains an excess", () => {
    expect(teamCountGuidance(41, 40, 5)).toBe(
      "Kelebihan 1 pemain eligible untuk 8 team × 5. Pindahkan 1 pemain ke waiting list atau naikkan kuota di Pengaturan.",
    );
  });
});
