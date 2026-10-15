type AuditEntry = {
  _id: unknown;
  action: string;
  createdAt: number;
  actorLabel: string;
  after?: string;
};
type MatchIdentity = { _id: unknown; matchKey: string };
export type MatchHistoryEntry = {
  id: string;
  matchId: string;
  action: string;
  createdAt: number;
  actorLabel: string;
  scoreA: number;
  scoreB: number;
  reason?: string;
};

// A bracket operator receives the same narrow result history as a tournament
// admin, without registration audits or raw before/after documents.
export function projectMatchHistory(
  activity: AuditEntry[],
  matches: MatchIdentity[],
): MatchHistoryEntry[] {
  const byId = new Map(matches.map((match) => [String(match._id), match]));
  return activity.slice(0, 30).flatMap((row) => {
    if (!["tournament.match.result", "tournament.match.correct"].includes(row.action) || !row.after)
      return [];
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(row.after);
    } catch {
      return [];
    }
    if (
      !payload ||
      typeof payload !== "object" ||
      !Number.isInteger(payload.scoreA) ||
      !Number.isInteger(payload.scoreB)
    )
      return [];
    const candidates = matches.filter((match) => match.matchKey === payload.matchKey);
    const matchId =
      typeof payload.matchId === "string"
        ? payload.matchId
        : candidates.length === 1
          ? String(candidates[0]._id)
          : undefined;
    if (!matchId || !byId.has(matchId)) return [];
    return [
      {
        id: String(row._id),
        matchId,
        action: row.action,
        createdAt: row.createdAt,
        actorLabel: row.actorLabel,
        scoreA: payload.scoreA as number,
        scoreB: payload.scoreB as number,
        ...(typeof payload.reason === "string" ? { reason: payload.reason.slice(0, 500) } : {}),
      },
    ];
  });
}
