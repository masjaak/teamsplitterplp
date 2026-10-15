// Pure builder for a FULL double-elimination bracket tree.
//
// Produces every match across the Winner Bracket (WB), Lower Bracket (LB),
// and a single Grand Final (GF), each pre-wired with:
//   - nextMatchNumber / nextSlot       — where the WINNER advances
//   - loserNextMatchNumber / loserNextSlot — where the LOSER drops (WB only)
//
// The Convex mutation persists this in one shot (2-pass insert, same pattern
// as the single-elim builder) and `updateMatchResult` just follows the wired
// links. No drop mapping is hardcoded in the UI.
//
// Scope: requires a power-of-two team count (4, 8, 16, 32, 64). This keeps
// the loser-drop topology exact and rematch-free-by-construction without the
// bye edge-cases that single-elim's play-in round handles. The admin UI gates
// DE selection to power-of-two counts; otherwise single-elim is used.
//
// Standard layout examples:
//   4 teams  → WB: 2+1 matches, LB: 1+1 matches, GF: 1  (total 6)
//   8 teams  → WB: 4+2+1,       LB: 2+2+1+1,      GF: 1  (total 13)
//   16 teams → WB: 8+4+2+1,     LB: 4+4+2+2+1+1,  GF: 1  (total 29)

export type DeSection = "winner" | "loser" | "grand_final";

export type DeMatch = {
  section: DeSection;
  isGrandFinalReset?: boolean;
  /** 1-based round number WITHIN the section. */
  round: number;
  /** Globally unique match number, 1-based, ascending. */
  matchNumber: number;
  teamA?: string;
  teamB?: string;
  status: "Upcoming";
  /** Where the winner advances. */
  nextMatchNumber?: number;
  nextSlot?: "A" | "B";
  /** Where the loser drops (WB matches only). */
  loserNextMatchNumber?: number;
  loserNextSlot?: "A" | "B";
};

export type DoubleEliminationStructure = {
  matches: DeMatch[];
  wbRounds: number;
  lbRounds: number;
};

export function isPowerOfTwo(n: number): boolean {
  return n >= 1 && (n & (n - 1)) === 0;
}

export function buildDoubleEliminationStructure(
  teamNames: readonly string[],
  includeGrandFinalReset = false,
): DoubleEliminationStructure {
  const B = teamNames.length;
  if (B < 4) throw new Error("Double elimination butuh minimal 4 team.");
  if (!isPowerOfTwo(B)) {
    throw new Error("Double elimination butuh jumlah team kelipatan 2 (4, 8, 16, 32, 64).");
  }
  const k = Math.log2(B);
  const matches: DeMatch[] = [];
  let mn = 1;
  const mk = (section: DeSection, round: number): DeMatch => {
    const m: DeMatch = { section, round, matchNumber: mn++, status: "Upcoming" };
    matches.push(m);
    return m;
  };

  // ----- Winner Bracket -----
  const wbRounds: DeMatch[][] = [];
  for (let r = 1; r <= k; r++) {
    const cnt = B / 2 ** r;
    const round: DeMatch[] = [];
    for (let i = 0; i < cnt; i++) {
      const m = mk("winner", r);
      if (r === 1) {
        m.teamA = teamNames[2 * i];
        m.teamB = teamNames[2 * i + 1];
      }
      round.push(m);
    }
    wbRounds.push(round);
  }
  // WB winner advancement.
  for (let r = 1; r < k; r++) {
    const cur = wbRounds[r - 1];
    const nxt = wbRounds[r];
    cur.forEach((m, i) => {
      m.nextMatchNumber = nxt[Math.floor(i / 2)].matchNumber;
      m.nextSlot = i % 2 === 0 ? "A" : "B";
    });
  }

  // ----- Lower Bracket -----
  let lbRoundNo = 0;
  let lbRoundsCount = 0;

  // LB R1: pair the WB R1 losers.
  lbRoundNo++;
  lbRoundsCount++;
  const lb1: DeMatch[] = [];
  for (let i = 0; i < B / 4; i++) lb1.push(mk("loser", lbRoundNo));
  wbRounds[0].forEach((m, i) => {
    m.loserNextMatchNumber = lb1[Math.floor(i / 2)].matchNumber;
    m.loserNextSlot = i % 2 === 0 ? "A" : "B";
  });
  let survivors = lb1;

  for (let r = 2; r <= k; r++) {
    // Major round: LB survivors (slot A) vs WB round-r losers (slot B).
    lbRoundNo++;
    lbRoundsCount++;
    const cnt = B / 2 ** r;
    const major: DeMatch[] = [];
    for (let i = 0; i < cnt; i++) major.push(mk("loser", lbRoundNo));
    survivors.forEach((m, i) => {
      m.nextMatchNumber = major[i].matchNumber;
      m.nextSlot = "A";
    });
    wbRounds[r - 1].forEach((m, i) => {
      m.loserNextMatchNumber = major[i].matchNumber;
      m.loserNextSlot = "B";
    });
    survivors = major;

    if (r < k) {
      // Minor round: LB survivors play each other.
      lbRoundNo++;
      lbRoundsCount++;
      const minor: DeMatch[] = [];
      for (let i = 0; i < survivors.length / 2; i++) minor.push(mk("loser", lbRoundNo));
      survivors.forEach((m, i) => {
        m.nextMatchNumber = minor[Math.floor(i / 2)].matchNumber;
        m.nextSlot = i % 2 === 0 ? "A" : "B";
      });
      survivors = minor;
    }
  }

  const lbFinal = survivors[0]; // exactly one LB champion match

  // ----- Grand Final -----
  const gf = mk("grand_final", 1);
  const wbFinal = wbRounds[k - 1][0];
  wbFinal.nextMatchNumber = gf.matchNumber;
  wbFinal.nextSlot = "A";
  lbFinal.nextMatchNumber = gf.matchNumber;
  lbFinal.nextSlot = "B";

  if (includeGrandFinalReset) {
    const reset = mk("grand_final", 2);
    reset.isGrandFinalReset = true;
    gf.nextMatchNumber = reset.matchNumber;
    gf.nextSlot = "A";
    gf.loserNextMatchNumber = reset.matchNumber;
    gf.loserNextSlot = "B";
  }

  return { matches, wbRounds: k, lbRounds: lbRoundsCount };
}
