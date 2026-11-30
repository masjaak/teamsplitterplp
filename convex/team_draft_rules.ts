// Pure rules for the Team Splitter draft (state machine in team_draft_rules.test.ts).
export type DraftTeam = {
  teamIndex: number;
  name?: string;
  captainPlayerId?: string;
  logoStorageId?: string;
  playerIds: string[];
};

/** Save-time check: lenient (incomplete teams OK) but never inconsistent. */
export function draftShapeError(teams: DraftTeam[], eligiblePlayerIds: string[]): string | null {
  const eligible = new Set(eligiblePlayerIds);
  const seen = new Set<string>();
  const indices = new Set<number>();
  for (const team of teams) {
    if (
      !Number.isInteger(team.teamIndex) ||
      team.teamIndex < 1 ||
      team.teamIndex > teams.length ||
      indices.has(team.teamIndex)
    ) {
      return "Nomor team draft tidak valid atau duplikat.";
    }
    indices.add(team.teamIndex);
    for (const id of team.playerIds) {
      if (!eligible.has(id)) return "Draft memuat pemain yang tidak eligible.";
      if (seen.has(id)) return "Satu pemain tidak boleh ada di lebih dari satu team.";
      seen.add(id);
    }
    if (team.captainPlayerId && !team.playerIds.includes(team.captainPlayerId)) {
      return `Kapten team ${team.teamIndex} harus anggota team itu.`;
    }
  }
  return null;
}

/** Publish-time check: everything a member-facing, competition-ready roster needs. */
export function draftPublishBlockers(
  teams: DraftTeam[],
  rules: { teamCount: number; teamSize: number; eligiblePlayerIds: string[] },
): string[] {
  const blockers: string[] = [];
  if (teams.length !== rules.teamCount) {
    blockers.push(`Butuh ${rules.teamCount} team, draft punya ${teams.length}.`);
  }
  for (const team of teams) {
    if (team.playerIds.length !== rules.teamSize) {
      blockers.push(
        `Team ${team.teamIndex} baru ${team.playerIds.length} dari ${rules.teamSize} pemain.`,
      );
    }
    if (!team.captainPlayerId) blockers.push(`Team ${team.teamIndex} belum punya kapten.`);
  }
  const assigned = new Set(teams.flatMap((team) => team.playerIds));
  const unassigned = rules.eligiblePlayerIds.filter((id) => !assigned.has(id)).length;
  if (unassigned > 0) blockers.push(`${unassigned} pemain eligible belum masuk team.`);
  return blockers;
}
