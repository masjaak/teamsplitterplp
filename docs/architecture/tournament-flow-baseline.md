# Tournament member flow baseline

Audit checkpoint: 2026-10-08. Source: canonical local checkout on
`production/plp-canonical`, baseline HEAD `d3a1801cce7ddb3cf302edcab0a242d255180aa4`.
The worktree was clean before this checkpoint. No production reads, writes, schema
changes, or deployments were performed.

## Context map

| Flow | Current owner and boundary |
| --- | --- |
| Room route → member UI | `src/routes/room.$roomCode.tsx` composes `src/features/tournament-participation/TournamentParticipationCard.tsx`. |
| Member UI → registration APIs | `tournamentParticipation.getMyTournamentParticipation`, `joinTournamentSolo`, `joinTournamentWithParty`, `leaveTournament`, and `listMemberPickerOptions`. |
| Member auth → registration snapshot | `requireRoomEligibleMemberProfile` resolves the authenticated profile; the existing room `players` row stores nickname, roles, rank/stars, participation mode, and optional preferred profile IDs. |
| Tournament admin → generated team | `/admin/tournament-management` composes `TournamentDetailPage`; `tournaments.generateTeams` delegates to `tournament_team_generation_handler.ts`, reads eligible room players and saved competitive selections, then writes selected teams to `tournamentParticipants`. |
| Generated team → room member projection | `getMyTournamentParticipation` reads `tournamentParticipants.by_tournamentId`, matches `rosterPlayerIds`, resolves persisted `catalogIdentity`, and derives JOINED → ASSIGNED reactively. |
| Profile | `/profile` reads `profiles.getMyProfile`; it has no tournament participation query or section. |

## Observations

- `PARTY_ALLOWED` is enforced in both the member UI and backend as team mode plus
  the effective room toggle. Party mutation rejects individual and missing-team
  tournament state.
- The generator returns each member's assigned competitive role. Tournament team
  persistence currently stores only the team's player IDs and catalog identity;
  it discards per-player assigned roles. `players.assignedRole` belongs to the
  room Split Team workflow and is not tournament-scoped.
- Registration stores preferred teammate profile IDs, but team generation does
  not consume them. The current registration path also reserves selected profiles
  from independent registration. This is a flow mismatch to resolve under the
  documented best-effort party policy, without weakening eligibility or uniqueness.
- Current team identity is persisted in `tournamentParticipants.catalogIdentity`
  and is the correct logo source for both admin and member projections.
- The current room projection chooses one latest non-archived tournament. A
  member Profile projection must enumerate the member's room registrations and
  their tournaments instead of copying that one-tournament helper.
- Existing schema already has indexed access for member profiles, room players,
  tournaments by room, and tournament participants by tournament. No new index
  is justified by the projection design at this checkpoint.
- An assigned-role snapshot would be additive but changes the schema. Production
  document-shape inspection for `mellow-ermine-742` is unavailable, so do not
  introduce that schema field until authorized read access is restored.

## Baseline tests before flow changes

Command: focused tournament generation, participation, projection, room UI, and
Profile tests (`11` files).

| Result | Evidence |
| --- | --- |
| 9 files / 109 tests passed | Existing generation, individual-mode guard, projection, eligibility, profile UI, and responsive checks. |
| 2 files / 10 tests failed | Eight room-registration party cases do not seed a team-mode tournament; two room-participation UI checks read the old route after the component moved to its feature owner. |

These are baseline harness failures, not regressions from this checkpoint. The
individual-mode party rejection is intentional and remains an acceptance rule.

## Acceptance contract before behavior changes

1. Keep `api.tournamentParticipation.*` function paths and preserve the current
   individual-mode party UI/backend rejection.
2. Team registration snapshots canonical member profile inputs; cancelled/invalid
   registrations and completed/archived tournaments do not appear as active.
3. Team generation preserves eligibility, unique assignment, team size, lock,
   role coverage, rank balance, and catalog identity behavior. Party intent is a
   final best-effort preference and cannot violate those hard constraints.
4. Generated member role must come from a stable tournament-scoped assignment
   source. Do not infer it from a room split role or a mutable profile.
5. The authenticated Profile projection supports multiple active tournaments,
   uses existing indexes, returns an explicit privacy whitelist, and updates
   reactively from canonical room/tournament state without a synchronization
   mutation.
6. Profile visual structure and room route behavior outside the tournament
   component remain unchanged.
7. Do not change schema, deploy, or access another Convex target without the
   required production-shape proof for `mellow-ermine-742`.
