// In-joke flavor lines for known mabar regulars. Pure helper —
// no DB, no schema, no telemetry. The Player Card calls this with
// the player's nickname; nullables propagate so we never render
// an empty CATATAN block for non-special players.
//
// Strict rules (reviewed before adding any new entry):
//   1. PLAYFUL ONLY. Never harsh / shaming / toxic. No "noob",
//      "beban", "troll", "AFK parah", etc.
//   2. EXACT NORMALIZED MATCH on the public NICKNAME, not the
//      registration name.
//   3. Match is case-insensitive AND collapses whitespace.
//   4. Partial matches do NOT trigger ("Pablo" alone returns null).
//
// Adding a new entry: append to SPECIAL_FLAVORS and add a unit
// test for the new key in `special-player-flavor.test.ts`.

const SPECIAL_FLAVORS: Array<{ key: string; line: string }> = [
  // Pablo Honey — known for the 2-game charger break.
  {
    key: "pablo honey",
    line: "Dua game dulu, charger memanggil.",
  },
  // El Jumawa — sometimes ilang-ilangan.
  {
    key: "el jumawa",
    line: "Kadang hilang dari map, tapi tetap dinanti.",
  },
];

function normalize(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

export function getSpecialPlayerFlavor(nickname: unknown): string | null {
  if (typeof nickname !== "string") return null;
  const key = normalize(nickname);
  if (!key) return null;
  for (const f of SPECIAL_FLAVORS) {
    if (f.key === key) return f.line;
  }
  return null;
}
