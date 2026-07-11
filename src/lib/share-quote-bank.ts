// Role-pooled quote bank for the Player Team Card "Misi Malam Ini"
// (or "Hasil Match" supporting line) — bapak-bapak ML mabar flavor.
//
// Each canonical role gets its own ~16-quote pool. The `Flex` pool
// is the fallback for missing / non-canonical roles.
//
// See `share-quote-bank.test.ts` for the documented role-priority
// ladder, determinism, and uniqueness contracts.
//
// Quotes are short (≤ 60 chars), Indonesian casual, safe (no SARA,
// no vulgar, no toxic), and intentionally relevant to the role's
// in-game responsibilities.

export type CanonicalRole =
  | "Roamer"
  | "Jungler"
  | "Midlaner"
  | "Goldlaner"
  | "Explaner";

export const CANONICAL_ROLES: ReadonlyArray<CanonicalRole> = [
  "Roamer",
  "Jungler",
  "Midlaner",
  "Goldlaner",
  "Explaner",
];

export const ROLE_QUOTE_POOLS: Record<
  CanonicalRole | "Flex",
  ReadonlyArray<string>
> = {
  Roamer: [
    "Buka map, bukan buka masalah.",
    "Roam jalan, drama jangan.",
    "Roamer kerja sosial tanpa gaji.",
    "Sinyal kuat, mental kuat.",
    "Bantu team, bukan debat team.",
    "Roam capek, pahala banyak.",
    "Roamer hilang, semua panik.",
    "Vision dulu, gank kemudian.",
    "Tank badan, hati jangan.",
    "Map gelap, jangan sok berani.",
    "Bantu lord, bukan bantu musuh.",
    "Set vision, set ekspektasi.",
    "Stun masuk, doa menyusul.",
    "Roamer support, bukan suporter.",
    "Buff aman, hati tentram.",
    "Roam rapi, kill gampang.",
  ],
  Jungler: [
    "Objektif aman, retri jangan meleset.",
    "Jungler fokus, buff jangan hilang.",
    "Retribution jangan sampai ketinggalan.",
    "Jungler telat, turtle lewat.",
    "Buff biru bukan warisan.",
    "Jungle rapi, team happy.",
    "Turtle kecil, impact besar.",
    "Lord jangan dilepas gratis.",
    "Lord masuk, doa menyusul.",
    "Jangan panik lihat lord.",
    "Turtle aman, mood nyaman.",
    "Counter jungle dulu, push kemudian.",
    "Smite tepat, gank cepat.",
    "Lord sebelum subuh.",
    "Objektif dulu, kill nanti.",
    "Jungler hadir, lawan kelar.",
  ],
  Midlaner: [
    "Rotasi dulu, ego nanti.",
    "Mid clear, hidup juga clear.",
    "Midlaner rotasi, bukan observasi.",
    "Mid cepat, rotasi tepat.",
    "Midlaner jangan cuma numpang lewat.",
    "Skill cooldown, emosi jangan.",
    "Ulti hemat, timing tepat.",
    "Mid clear dulu, baru bantu war.",
    "Burst rapi, war selesai.",
    "Mid tower, mid power.",
    "Wave clear, head clear.",
    "Mid stable, team able.",
    "Skill miss, hadir jangan.",
    "Setup combo, bukan setup drama.",
    "Mid rotasi, win kondisi.",
    "Mid push, bukan mid pasrah.",
  ],
  Goldlaner: [
    "Goldlaner sabar, late game bayar.",
    "Farming rapi, cicilan menanti.",
    "Goldlaner hidup sampai late.",
    "Gold cukup, ego secukupnya.",
    "Gold lane sepi, damage nanti.",
    "Late game masih ada harapan.",
    "Gold cukup buat item, bukan cicilan.",
    "Carry sabar, carry bayar.",
    "Last hit dulu, tilt nanti.",
    "Farm rapi, war jelas pemenang.",
    "Item complete, mental complete.",
    "CS rajin, rezeki rapi.",
    "Goldlaner tenang, late game menang.",
    "Carry diam, lawan kelam.",
    "Beli item, jangan beli alasan.",
    "Farm > drama.",
  ],
  Explaner: [
    "Explaner kuat di lane.",
    "Kuat di lane, kuat juga cicilan.",
    "Kuat di lane, kuat juga tekanan hidup.",
    "Explaner jangan sendirian terus.",
    "Tahan badan, tahan omongan.",
    "Exp tahan badan, tahan omongan.",
    "Sidelane aman, war menang.",
    "Pressure lane, bukan pressure team.",
    "Tank ke war, bukan ke debat.",
    "Split push tanpa split rumah tangga.",
    "Front line dulu, story line kemudian.",
    "Inisiasi rapi, win condition jadi.",
    "Lane menang, mental tenang.",
    "Bawa pressure, bukan bawa drama.",
    "Tahan damage, tahan godaan recall.",
    "Explaner stabil, team mobil.",
  ],
  Flex: [
    "Siap isi role, siap disalahin juga.",
    "Bapak-bapak juga bisa clutch.",
    "Yang penting kompak dulu.",
    "Kalau kalah, salah draft aja.",
    "Mabar dulu, drama nanti saja.",
    "Bapak hadir, team solid.",
    "Main boleh panas, kepala tetap dingin.",
    "Fleksibel di role, bukan di alasan.",
    "Pegang apa aja, asal team aman.",
    "Siap war, siap disalahin.",
    "Mabar rapi, tidur nyenyak.",
    "Jangan ego pick, kita satu team.",
    "Apapun rolenya, hadir jadi pemenang.",
    "Flex hero, fix mental.",
    "Main santai, objektif tetap jalan.",
    "Rank boleh mythic, attitude tetap epic.",
  ],
};

// ---------------------------------------------------------------------------
// Stable hash + seeded RNG so every (roomId, playerId) pair always
// resolves to the same quote, across reloads and devices.
// ---------------------------------------------------------------------------

/** FNV-1a 32-bit string hash. Fast, deterministic, no deps. */
function fnv1a(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return h >>> 0;
}

/** Seeded LCG for deterministic shuffles. */
function seededRng(seed: number): () => number {
  let state = (seed || 1) >>> 0;
  return () => {
    state = (state * 1103515245 + 12345) >>> 0;
    return state / 0x100000000;
  };
}

function shuffle<T>(arr: ReadonlyArray<T>, seed: string): T[] {
  const rng = seededRng(fnv1a(seed || "_"));
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function canonicalize(
  role: string | undefined,
): CanonicalRole | "Flex" {
  if (!role) return "Flex";
  const key = role.charAt(0).toUpperCase() + role.slice(1).toLowerCase();
  return CANONICAL_ROLES.includes(key as CanonicalRole)
    ? (key as CanonicalRole)
    : "Flex";
}

export type GetPlayerCardQuoteOpts = {
  roomId: string;
  playerId: string;
  nickname?: string;
  /** Final role chosen by Split Team. Highest priority. */
  assignedRole?: string;
  /** Form-input main role. Fallback when assignedRole is empty. */
  mainRole?: string;
  /** Form-input secondary role. Last fallback before Flex. */
  secondaryRole?: string;
  /** Roster of player IDs in this room. When provided, the helper
   *  distributes quotes from the matching role pool by sorted index
   *  so two players on the same role usually get distinct quotes. */
  allPlayerIds?: string[];
};

/**
 * Pick a role-pooled quote for the player card. Stable across
 * reloads — same (roomId, playerId, role) → same quote.
 */
export function getPlayerCardQuote(opts: GetPlayerCardQuoteOpts): string {
  // Resolve role via priority ladder.
  const role =
    canonicalize(opts.assignedRole) !== "Flex"
      ? canonicalize(opts.assignedRole)
      : canonicalize(opts.mainRole) !== "Flex"
        ? canonicalize(opts.mainRole)
        : canonicalize(opts.secondaryRole) !== "Flex"
          ? canonicalize(opts.secondaryRole)
          : "Flex";
  const pool = ROLE_QUOTE_POOLS[role];
  if (pool.length === 0) return "";

  const room = (opts.roomId || "").trim() || "_";
  const me =
    (opts.playerId || "").trim() ||
    (opts.nickname || "").trim() ||
    "_";

  // Path A: caller supplied roster — distribute uniquely within the
  // role pool by sorted index. With 5-per-team mabars there are at
  // most 6 same-role players (one per team), all 16-entry pools
  // accommodate without collision.
  if (opts.allPlayerIds && opts.allPlayerIds.length > 0) {
    const sorted = [...opts.allPlayerIds].sort();
    const idx = sorted.indexOf(opts.playerId);
    if (idx >= 0) {
      // Seed shuffle by (room, role) so every player on this role
      // in this room sees the same shuffled order — siblings get
      // contiguous slots without collisions.
      const shuffled = shuffle(pool, `${room}::${role}`);
      return shuffled[idx % shuffled.length];
    }
  }

  // Path B: hash-based single-quote pick within the role pool.
  const h = fnv1a(`${room}::${role}::${me}`);
  return pool[h % pool.length] ?? pool[0];
}

// ---------------------------------------------------------------------------
// Backward compatibility — flattened bank kept for any consumer
// importing `QUOTE_BANK`. Tests that previously asserted on the
// global flat list of 100 quotes are obsoleted by this refactor;
// see `share-quote-bank.test.ts` for the new role-aware specs.
// ---------------------------------------------------------------------------
export const QUOTE_BANK: ReadonlyArray<string> = [
  ...ROLE_QUOTE_POOLS.Roamer,
  ...ROLE_QUOTE_POOLS.Jungler,
  ...ROLE_QUOTE_POOLS.Midlaner,
  ...ROLE_QUOTE_POOLS.Goldlaner,
  ...ROLE_QUOTE_POOLS.Explaner,
  ...ROLE_QUOTE_POOLS.Flex,
];
