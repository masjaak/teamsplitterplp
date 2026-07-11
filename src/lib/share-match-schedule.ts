// Pure builder for the "Copy Jadwal" share text on the public room.
//
// Groups matches by round and emits a WhatsApp-friendly text block
// using team SHORT codes (e.g. "CS vs RM") so the output stays
// scannable in chat. Falls back to full team names when the caller's
// resolveCode helper returns an empty string.
//
// See `share-match-schedule.test.ts` for the documented state
// machine and rendering invariants.

type MatchRow = {
  round: number;
  matchNumber: number;
  teamAName?: string;
  teamBName?: string;
  byeTeamName?: string;
  teamAScore?: number;
  teamBScore?: number;
  winnerTeamName?: string;
  status: "Upcoming" | "Finished" | "Bye";
};

export type MatchScheduleShareOpts = {
  roomTitle: string;
  roomUrl: string;
  matches: MatchRow[];
  /** Maps a team's full name to its short code (e.g. RM, CS, BT).
   *  Returning empty string falls back to the full name in output. */
  resolveCode: (name?: string) => string;
};

function code(resolve: (n?: string) => string, name?: string): string {
  if (!name) return "";
  const c = (resolve(name) || "").trim();
  return c || name;
}

function renderMatch(
  m: MatchRow,
  resolve: (n?: string) => string,
): string {
  if (m.status === "Bye" && m.byeTeamName) {
    return `Match ${m.matchNumber}: BYE - ${m.byeTeamName}`;
  }
  if (m.status === "Finished" && m.winnerTeamName) {
    const a = code(resolve, m.teamAName);
    const b = code(resolve, m.teamBName);
    const winner = code(resolve, m.winnerTeamName);
    return `Match ${m.matchNumber}: ${a} ${m.teamAScore ?? 0} - ${m.teamBScore ?? 0} ${b} (${winner} menang)`;
  }
  const a = code(resolve, m.teamAName);
  const b = code(resolve, m.teamBName);
  return `Match ${m.matchNumber}: ${a} vs ${b}`;
}

function groupByRound(matches: MatchRow[]): Map<number, MatchRow[]> {
  const map = new Map<number, MatchRow[]>();
  for (const m of matches) {
    const arr = map.get(m.round) ?? [];
    arr.push(m);
    map.set(m.round, arr);
  }
  // Within each round, sort by matchNumber for deterministic output.
  for (const arr of map.values()) {
    arr.sort((x, y) => x.matchNumber - y.matchNumber);
  }
  return map;
}

export function buildMatchScheduleText(opts: MatchScheduleShareOpts): string {
  const lines: string[] = [
    `🔥 JADWAL MATCH`,
    opts.roomTitle.toUpperCase(),
    "",
  ];
  if (opts.matches.length === 0) {
    lines.push("Jadwal belum tersedia");
  } else {
    const grouped = groupByRound(opts.matches);
    const rounds = [...grouped.keys()].sort((a, b) => a - b);
    rounds.forEach((round, i) => {
      if (i > 0) lines.push("");
      lines.push(`Babak ${round}`);
      for (const m of grouped.get(round) ?? []) {
        lines.push(renderMatch(m, opts.resolveCode));
      }
    });
  }
  lines.push("");
  lines.push("Cek roster:");
  lines.push(opts.roomUrl);
  return lines.join("\n").trimEnd();
}
