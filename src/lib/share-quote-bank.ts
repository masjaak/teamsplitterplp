// 100-quote bank for the Player Team Card "Misi Malam Ini" line.
//
// Curated bapak-bapak Mobile Legends mabar quotes. Safe (no SARA, no
// vulgar, no toxic), short (≤ 60 chars), Indonesian casual.
//
// See `share-quote-bank.test.ts` for the documented determinism and
// uniqueness contracts.

export const QUOTE_BANK: ReadonlyArray<string> = [
  "Rotasi dulu, ego nanti.",
  "Lord aman, rumah juga aman.",
  "Push rank sebelum anak bangun.",
  "Farming rapi, cicilan menanti.",
  "Map kebuka, hati tertutup.",
  "Jangan war pas sinyal goyang.",
  "Kopi dulu, savage kemudian.",
  "Roam jalan, drama jangan.",
  "Retribution jangan sampai ketinggalan.",
  "Mid clear, hidup juga clear.",
  "Turet dijaga, emosi ditahan.",
  "Gold cukup, ego secukupnya.",
  "Main santai, objektif tetap jalan.",
  "Lord sebelum subuh.",
  "War boleh, lupa kerja jangan.",
  "Anak tidur, rank naik.",
  "Split push tanpa split rumah tangga.",
  "Recall boleh, nyerah jangan.",
  "Roamer kerja sosial tanpa gaji.",
  "Jungler fokus, buff jangan hilang.",
  "Goldlaner sabar, late game bayar.",
  "Midlaner rotasi, bukan observasi.",
  "Explaner kuat di lane.",
  "Tank badan, hati jangan.",
  "Minion dulu, menang nanti.",
  "Jangan panik lihat lord.",
  "War rapi, chat sepi.",
  "Draft santai, eksekusi tajam.",
  "Skill cooldown, emosi jangan.",
  "Sinyal kuat, mental kuat.",
  "Push dulu, rebahan kemudian.",
  "Buka map, bukan buka masalah.",
  "Objektif aman, retri nyaman.",
  "Lane kalah, alasan jangan.",
  "Gank datang, jangan bengong.",
  "Turtle kecil, impact besar.",
  "Ulti hemat, timing tepat.",
  "Jangan recall depan musuh.",
  "Menang syukur, kalah evaluasi.",
  "Mabar rapi, tidur nyenyak.",
  "Lord diambil, gengsi ditinggal.",
  "Buff biru bukan warisan.",
  "Bantu team, bukan debat team.",
  "War jangan sambil nyuapin.",
  "Rank naik, tensi turun.",
  "Late game masih ada harapan.",
  "Jangan solo kalau belum jago.",
  "Push rank pakai perasaan secukupnya.",
  "Gold cukup buat item, bukan cicilan.",
  "Minimap dilihat, bukan pajangan.",
  "Lane dijaga, keluarga utama.",
  "Mabar malam, kerja pagi.",
  "Jangan flame, kita bapak-bapak.",
  "Objective dulu, montage belakangan.",
  "Turret musuh lebih penting dari chat.",
  "Kalah lane bukan akhir dunia.",
  "Jangan ngejar kill sampai lupa lord.",
  "Sabar, ini bukan MPL.",
  "Bapak-bapak juga bisa clutch.",
  "Jangan panik, masih ada base.",
  "Recall tipis, mental tebal.",
  "War menang, grup tenang.",
  "Dipegang santai, dimainkan serius.",
  "Jangan overcommit, cicilan sudah cukup.",
  "Lord masuk, doa menyusul.",
  "Skill boleh miss, hadir jangan.",
  "Jangan AFK, admin mencatat.",
  "Roam capek, pahala banyak.",
  "Gold lane sepi, damage nanti.",
  "Jungle rapi, team happy.",
  "Mid cepat, rotasi tepat.",
  "Exp tahan badan, tahan omongan.",
  "Kill bukan segalanya, turret iya.",
  "War jangan modal nekat.",
  "Turtle aman, mood nyaman.",
  "Draft bagus, jangan throw.",
  "Semua bisa comeback, kecuali baterai 1%.",
  "Jangan war pas istri manggil.",
  "Main boleh panas, kepala tetap dingin.",
  "Lord jangan dilepas gratis.",
  "Map gelap, jangan sok berani.",
  "Roamer hilang, semua panik.",
  "Jungler telat, turtle lewat.",
  "Goldlaner hidup sampai late.",
  "Midlaner jangan cuma numpang lewat.",
  "Explaner jangan sendirian terus.",
  "Teamfight rapi, screenshot siap.",
  "Mabar dulu, drama nanti saja.",
  "Jangan ego pick, kita satu team.",
  "Buff aman, hati tentram.",
  "Turret dulu, recall nanti.",
  "Bantu lord, bukan bantu musuh.",
  "Jangan masuk semak tanpa doa.",
  "Rank boleh mythic, attitude tetap epic.",
  "Bapak hadir, team solid.",
  "Jangan sampai kalah sama ngantuk.",
  "Main malam, mental pagi.",
  "Kalau kalah, salah draft aja.",
  "Yang penting kompak dulu.",
  "Siap war, siap disalahin.",
];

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

function shuffleQuotesForRoom(roomKey: string): string[] {
  const seed = fnv1a(roomKey || "_");
  const rng = seededRng(seed);
  const arr = [...QUOTE_BANK];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export type GetPlayerCardQuoteOpts = {
  roomId: string;
  playerId: string;
  nickname?: string;
  /** Roster of player IDs in this room. When provided, the helper
   *  guarantees each player gets a UNIQUE quote (assuming roster ≤
   *  100). Omit if the caller only knows about one player. */
  allPlayerIds?: string[];
};

/**
 * Pick a quote for the player card. Stable across reloads — same
 * (roomId, playerId) → same quote.
 */
export function getPlayerCardQuote(opts: GetPlayerCardQuoteOpts): string {
  if (QUOTE_BANK.length === 0) return "";
  const room = (opts.roomId || "").trim() || "_";
  const me = (opts.playerId || "").trim() || (opts.nickname || "").trim() || "_";

  // Path A: caller supplied the roster — distribute quotes uniquely.
  if (opts.allPlayerIds && opts.allPlayerIds.length > 0) {
    // Sort the roster so the assignment is order-insensitive.
    const sorted = [...opts.allPlayerIds].sort();
    const idx = sorted.indexOf(opts.playerId);
    if (idx >= 0) {
      const shuffled = shuffleQuotesForRoom(room);
      return shuffled[idx % shuffled.length] ?? QUOTE_BANK[0];
    }
    // Fall through — playerId wasn't in roster (rare; race condition
    // between roster fetch and card render). Use hash fallback.
  }

  // Path B: hash-based single-quote selection. Same room+player still
  // deterministic, just not coordinated with other players.
  const h = fnv1a(`${room}::${me}`);
  return QUOTE_BANK[h % QUOTE_BANK.length] ?? QUOTE_BANK[0];
}
