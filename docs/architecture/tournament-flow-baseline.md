# Tournament member flow baseline

Audit checkpoint: 2026-10-08. Source: canonical local checkout on
`production/plp-canonical`, baseline HEAD `d3a1801cce7ddb3cf302edcab0a242d255180aa4`.
The worktree was clean before this checkpoint. No production reads, writes, schema
changes, or deployments were performed.

## Context map

| Flow                                    | Current owner and boundary                                                                                                                                                                                                                                              |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Room route → member UI                  | `src/routes/room.$roomCode.tsx` passes the room code to `src/features/room/RoomRegistrationPage.tsx`; that page composes participation, confirmation, brackets, and the public participant list.                  |
| Member UI → registration APIs           | `tournamentParticipation.getMyTournamentParticipation`, `joinTournamentSolo`, `joinTournamentWithParty`, `leaveTournament`, and `listMemberPickerOptions`.                                                                                                              |
| Member auth → registration snapshot     | `requireRoomEligibleMemberProfile` resolves the authenticated profile; the existing room `players` row stores nickname, roles, rank/stars, participation mode, and optional preferred profile IDs.                                                                      |
| Tournament admin → generated team       | `/admin/tournament-management` composes `TournamentDetailPage`; `tournaments.generateTeams` delegates to `tournament_team_generation_handler.ts`, reads eligible room players and saved competitive selections, then writes selected teams to `tournamentParticipants`. |
| Generated team → room member projection | `getMyTournamentParticipation` reads `tournamentParticipants.by_tournamentId`, matches `rosterPlayerIds`, resolves persisted `catalogIdentity`, and derives JOINED → ASSIGNED reactively.                                                                               |
| Profile                                 | `/profile` composes `ProfileActiveTournaments`, which subscribes to authenticated `tournamentParticipation.listMyActiveTournamentParticipations` alongside the existing profile query.                                                                                                                                           |

## Observations

- `PARTY_ALLOWED` is enforced in both the member UI and backend as team mode plus
  the effective room toggle. Party mutation rejects individual and missing-team
  tournament state.
- The generator returns each member's assigned competitive role. Tournament team
  persistence currently stores only the team's player IDs and catalog identity;
  it discards per-player assigned roles. `players.assignedRole` belongs to the
  room Split Team workflow and is not tournament-scoped.
- Registration stores preferred teammate profile IDs and team generation consumes
  them as a deterministic best-effort preference. Teammates register independently;
  a preference never reserves or creates another participant and cannot weaken
  eligibility, identity uniqueness, team-size, role-coverage, or rank-balance rules.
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

| Result                     | Evidence                                                                                                                                                                    |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 9 files / 109 tests passed | Existing generation, individual-mode guard, projection, eligibility, profile UI, and responsive checks.                                                                     |
| 2 files / 10 tests failed  | Eight room-registration party cases do not seed a team-mode tournament; two room-participation UI checks read the old route after the component moved to its feature owner. |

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

## Verified implementation checkpoint

Checkpoint: 2026-10-08. Local tests only; no production query, schema change, or
deployment.

- Party preferences are now consumed by both saved-selection and fallback team
  generation. A preference only affects deterministic placement when the result
  preserves team shape and core-role coverage and does not widen rank score gap.
  Independent teammate registration remains allowed; selecting a teammate is a
  preference, not a registration.
- Generation fails with an explicit error when eligible rows share a canonical
  member identity. Invalid, canceled, no-show, and reserve rows do not create a
  false active identity duplicate. Existing selected teams remain unchanged on
  rejection.
- Member solo rejoin, party edits, and leave now consult selected tournament
  team rosters as well as the legacy room `teamName`. The lookup is indexed by
  `tournaments.by_roomId` and `tournamentParticipants.by_tournamentId` and
  covers every tournament attached to that room.
- The room projection no longer exposes an assigned team after that member's
  registration becomes invalid.
- The room participation card now displays the public tournament name, mode,
  lifecycle status, room registration state/deadline, and whether team
  generation follows registration close. `roomTournamentSummary.getForRoom`
  returns a whitelist only; it reads the room by ID and tournaments through
  `tournaments.by_roomId`, with no player/profile/private-member reads. Draft
  and archived tournament summaries remain hidden. This endpoint keeps the
  shared `rooms.getRoomByCode` payload unchanged.
- `tournamentParticipation.listMyActiveTournamentParticipations` now derives
  Profile cards from authenticated member-owned `players`, rooms, tournaments,
  and selected team participants. It supports multiple tournaments, includes
  participating drafts, excludes canceled/no-show/reserve players and completed
  or archived tournaments, and sorts by ongoing → ready → registration closed
  → registration open → draft. The response contains only tournament/room
  labels and identifiers, participation state, catalog team identity, and
  roster readiness; it does not return teammate rows or private member data.
- Projection access uses `players.by_clerkUserId` and `players.by_profileId`,
  `rooms.by_roomCode` only for legacy rows missing `roomId`,
  `tournaments.by_roomId`, and `tournamentParticipants.by_tournamentId`.
  Work is bounded by that member's registration rows, their rooms' tournaments,
  and each selected tournament's participant rows; there is no full-table scan.
- `/profile` now mounts `Turnamen Aktif`. It shows the tournament mode/status,
  registration state/deadline, waiting state for unassigned team-mode members,
  canonical catalog logo/name for assigned teams, and `Lihat Turnamen` back to
  the room. Individual mode has no team card.
- `/profile` is now a 7-line route shell. `ProfilePage.tsx` owns the profile
  workflow and composition; the review form, status/support cards, and
  account-linked cards have separate feature owners. The approved avatar,
  card, edit, and responsive layout markup is unchanged.
- The generated assigned role is still unavailable. `generateTeams` currently
  discards its per-player role output and the persisted tournament participant
  has no role snapshot. `players.assignedRole` and saved room selection roles
  are not equivalent. The profile response marks this as unavailable; do not
  infer it or add schema until production document shapes on
  `mellow-ermine-742` can be inspected.

Checkpoint regression coverage:

- `convex/competitive_selection.test.ts` covers bounded party intent and
  role/rank guardrails.
- `convex/tournament_participant_projection.test.ts` covers historical-row
  identity handling and generation rejection for active duplicates.
- `convex/member_tournament_team_projection.test.ts` covers reactive assignment,
  direct mutation locks, and canceled member projection.
- `convex/myActiveTournamentParticipations.test.ts` covers multiple tournament
  order, assignment/team identity, canceled/completed/archived exclusion, and
  projection privacy.
- `src/lib/profile-tournament-ui.test.ts` covers Profile section labels, room
  CTA, individual/team separation, and the unassigned team state.

Focused tournament/Profile checkpoint: 14 files / 140 tests; the room summary
focused suite passes 6 files / 38 tests. The full local suite passes: 350 files /
3,974 tests (serial run; one earlier two-worker run hit transient worker-start
timeouts, and its Hermes timeout passed in isolation). Typecheck and the
generated Convex API contract pass (183 frontend `anyApi` references); the production build and
183-file public artifact contract pass. Profile responsive visual checks pass
at 360/390/430/1280/1440px, and public desktop/mobile diffs remain 0.045% /
0.000%. Hermes isolation and the 29-route stable catalog pass.

Route smoke hydrates all catalogued non-auth routes, including `/profile` and
the admin/tournament routes. Four auth callback/app-launch cases still fail
because the production Clerk key rejects localhost origins with HTTP 400. The
production release guard has not run from a clean committed worktree yet. The
new room summary endpoint requires a compatible Convex deployment before the
frontend is released. No production query, schema change, or deployment occurred.

## 2026-10-09 lifecycle enforcement checkpoint

The follow-up audit found the room registration fields and tournament lifecycle
status could disagree. Before this checkpoint, `tournaments.transition` changed
only the room during open/close, team generation accepted draft/open states, and
member join mutations trusted room state alone. The room summary could therefore
advertise an open registration for a completed tournament.

The lifecycle header now sends open/close through `tournaments.transition`. That
mutation updates the room registration fields and tournament status together,
rejects reopening a ready, ongoing, completed, or archived tournament, and allows
an idempotent open/close to repair legacy status/room mismatches. Draft can close
registration, but it cannot become Ready until registration is closed. Safe close
remains available after Ready to Completed if a legacy room was reopened.

Member join and party mutations now require `registration_open` for a linked
tournament and an open room. The member projection applies the same room and
tournament checks to `canEdit` and `teamJoinEnabled`; an open toggle alone cannot
enable party registration. The public room summary and active Profile projection
report registration as closed whenever tournament status is not
`registration_open`, even if an old room row still says open. Team generation
requires both lifecycle status `registration_closed` and closed room registration.

The direct fallback team input now selects a valid secondary role before Flex
when the primary role is outside the competitive role set. Primary roles remain
preferred when both snapshots are valid. Party placement remains best effort.

Member participation implementation helpers moved to
`convex/tournamentParticipationHelpers.ts`; the `api.tournamentParticipation.*`
registrations and argument validators remain in the bounded facade.

Focused regression coverage verifies the lifecycle transitions, blocked joins,
room/Profile registration projection, generation gate, secondary-role fallback,
and the backend audit-log capabilities. Generated assigned-role persistence still
requires production document-shape inspection on `mellow-ermine-742`; no schema
change, deployment, or production write was made in this checkpoint.

## Resume audit — 2026-10-09

The admin format workflow is isolated in
`src/features/admin/tournaments/tabs/TournamentFormatTab.tsx`; the detail page is a
159-line access/query/tab coordinator. The 499-line format owner retains the existing
preview, save, group assignment, stage, publish, and advancement behavior. Its
architecture contract and format-model tests pass. No tournament API path, schema,
permission, visual, or business rule changed in this extraction.

The active Profile projection is implemented. It queries the member's indexed
`players.by_clerkUserId` and `players.by_profileId` rows, resolves room IDs (using
`rooms.by_roomCode` only for legacy players without `roomId`), reads each room's
tournaments through `tournaments.by_roomId`, and reads selected team participants
through `tournamentParticipants.by_tournamentId`. Its expected cardinality is the
authenticated member's registration rows, those rows' rooms, the active tournaments
attached to those rooms, and the selected tournament rosters. It performs no full-table
scan and returns no teammate IDs or private profile/contact/Clerk fields. Profile cards
support multiple tournaments, sort by lifecycle relevance, exclude canceled/no-show/
reserve members and completed/archived tournaments, and update reactively when team
participants change.

Snapshot policy: `playerPatchFromProfile` snapshots the approved display name, main and
secondary role, rank, rank stars, participation mode, and profile/member linkage into the
room `players` registration when the member joins or edits registration. Once room and
tournament registration close, member registration mutations are rejected and team
generation uses the stored player and competitive-selection snapshots. Profile edits do
not mutate the active room registration or rebalance a generated team. Catalog logo/name
comes from `tournamentParticipants.catalogIdentity`; stage and match state remains owned
by tournament stages and matches.

The generator returns `assignedCompetitiveRole` and fallback metadata for each team
member, but `generateTeamsHandler` persists only `rosterPlayerIds` and catalog identity.
The member Profile and Admin Review therefore expose the role as unavailable;
`players.assignedRole` and current saved-selection roles are not stable replacements. A
production read-only shape attempt explicitly targeted `mellow-ermine-742`, limited the
read to three `tournamentParticipants`, and printed no record values. Convex returned
“You don't have access to the selected project.” No document was read, no schema change
was made, and no other deployment was selected. Do not add the role snapshot until
authorized production shape inspection is available.

Current member-flow regression set: **15 files / 149 tests PASS**. The full suite passes
**353 files / 4,034 tests**; typecheck plus 183 frontend Convex API references and 18
Landing Assets references pass. The production-targeted build uses
`mellow-ermine-742`. Profile responsive and public visual checks pass; route smoke
hydrates all covered non-auth routes, while the four auth callback/app-launch cases
remain blocked by the production Clerk key rejecting localhost origins. The
`ADMIN_FEATURE_FIX` release guard passes on `dcd1cfe`. No production data or deployment
was changed.

## Legacy room-team projection regression — 2026-10-09

A focused regression test showed that a team-mode member with an old room-level
`player.teamName` but no generated `tournamentParticipants` team was projected as
already assigned. That bypassed the intended “Menunggu pembagian tim dari admin” state.
The member projection now derives `assignedTeam` only from the canonical tournament-team
projection. It exposes `legacyRoomTeamLocked` separately so the UI can explain why an
old room assignment still prevents editing or leaving, while backend mutations keep the
same lock. Individual behavior and tournament team identity ownership are unchanged.

The regression verifies the member remains `joined`, has no tournament team, sees the
waiting state, and cannot bypass the legacy room lock through solo-join or leave
mutations. Focused coverage passes (**8 files / 53 tests**); the complete suite passes
(**353 files / 4,036 tests**), typecheck and the production-targeted build pass. A final
route-smoke retry hydrates every covered public, member, and admin route. The same four
auth callback/app-launch cases fail because the production Clerk key rejects localhost
origins with HTTP 400. Generated assigned-role persistence remains deferred until
authorized read-only inspection of production document shapes on `mellow-ermine-742`;
no production data or deployment was changed.

## Generated tournament role snapshot — 2026-10-09

Read-only access was restored for the exact production deployment
`mellow-ermine-742`. A bounded sample of the 100 newest team participant documents
contained `rosterPlayerIds` and some `catalogIdentity` values, but none of the sampled
documents contained an assigned-role snapshot. No document values containing member
identifiers or contact data were returned.

`tournamentParticipants.rosterRoleAssignments` is now an optional roster-role snapshot
written from the existing generator output. It stores the player ID, assigned competitive
role, and existing fallback-input marker. The team participant's `rosterPlayerIds` remains
the membership source. Admin Team Review, the room member roster, and the active Profile
projection read the same snapshot. Legacy documents without it continue to validate and
return a null/unavailable role; profile preference edits do not change it.

The focused projection/generation and member UI regression set passes (**6 files / 34 tests**), and
`npm run typecheck` plus the generated Convex API contract pass. No schema was deployed and
no production data was changed. Community metadata readback confirmed the Season 3 showcase
record exists without desktop or mobile image storage IDs; authenticated upload, save,
refresh, and render proof remains outstanding.
