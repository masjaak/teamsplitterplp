import { BRANDED_TEAMS } from "./branded-teams";

// Pure helper that produces a deterministic list of N team names for
// admin's "Isi Dummy Team" preview. Used by the Tournament Builder to
// populate a fresh bracket so admin can eyeball the layout (especially
// for the 16-team S2 bracket) before any real team has registered.
//
// State machine (regression-tested in dummy-team-names.test.ts):
//
//   count <= 0 / NaN / non-finite                  → []
//   count fractional                               → floored
//   count <= BRANDED_TEAMS.length                  → first N branded names
//   count > BRANDED_TEAMS.length                   → branded names + "Tim Sample N"
//                                                    (N continues the sequence)
//
// Why these rules:
//   - Branded names match the visual identity used everywhere else in
//     the app (logo, color, code) so admin sees the real-looking layout.
//   - Beyond the 10 branded entries, "Tim Sample N" reads as obviously
//     fake — admin won't confuse them with real registered teams.
//   - Deterministic so same input → same output: easier to reason
//     about, easier to test.

export function getDummyTeamNames(count: number): string[] {
  if (typeof count !== "number" || !Number.isFinite(count)) return [];
  const n = Math.floor(count);
  if (n <= 0) return [];

  const out: string[] = [];
  const brandedLen = BRANDED_TEAMS.length;
  const fromBranded = Math.min(n, brandedLen);
  for (let i = 0; i < fromBranded; i++) {
    out.push(BRANDED_TEAMS[i].name);
  }
  // "Tim Sample 11", "Tim Sample 12", ... up to count.
  for (let i = brandedLen; i < n; i++) {
    out.push(`Tim Sample ${i + 1}`);
  }
  return out;
}
