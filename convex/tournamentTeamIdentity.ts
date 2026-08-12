import { findBrandedTeamByName, type BrandedTeam } from "../src/lib/branded-teams";

export type TournamentTeamIdentity = {
  key: string;
  name: string;
  code: string;
  accent: string;
  logoSrc: string;
};

export function snapshotTournamentTeamIdentity(team: BrandedTeam): TournamentTeamIdentity {
  return {
    key: team.key,
    name: team.name,
    code: team.code,
    accent: team.accent,
    logoSrc: team.logoSrc,
  };
}

/**
 * New team participants carry the identity atomically. The name fallback is
 * only for historical rows created before catalogIdentity existed.
 */
export function resolveTournamentTeamIdentity(participant: {
  sourceType?: string;
  displayName?: string;
  catalogIdentity?: TournamentTeamIdentity;
}): TournamentTeamIdentity | undefined {
  if (participant.catalogIdentity?.key && participant.catalogIdentity.name) {
    return participant.catalogIdentity;
  }
  if (participant.sourceType !== "team") return undefined;
  const legacy = findBrandedTeamByName(participant.displayName ?? "");
  return legacy.index > 0 ? snapshotTournamentTeamIdentity(legacy) : undefined;
}
