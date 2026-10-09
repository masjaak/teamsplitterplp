# Tournament Management architecture

## Status and routes

Tournament Management is `ACTIVE_PARTIAL`; production behavior is `UNKNOWN` unless a
specific authenticated production smoke is recorded. Its canonical capability is
`tournament_management`.

| Surface                            | Owner                                                                                                    | Notes                                                                                                                                               |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/admin/tournaments`               | `TournamentListPage.tsx`                                                                                 | Canonical list and dashboard summary                                                                                                                |
| `/admin/tournaments/new`           | `TournamentNewPage.tsx`                                                                                  | Creation; `tournament_management` frontend gate and `roomOptions` backend guard                                                                     |
| `/admin/tournaments/$tournamentId` | `TournamentDetailPage.tsx`                                                                               | Capability gate, `getAdmin`, header, tab composition                                                                                                |
| `/admin/tournaments/rooms`         | `RoomManagementPage.tsx`                                                                                 | Supporting room workflow                                                                                                                            |
| `/admin/tournaments/legacy`        | `RoomManagementPage.tsx`                                                                                 | Compatibility alias                                                                                                                                 |
| `/admin/tournaments/legacy-tools`  | `LegacyRoomToolsPage.tsx` + competitive selection/split workflows + `players/LegacyRoomPlayerActions.ts` | Hidden compatibility route; frontend query owner is gated on `tournament_management`; backend compatibility APIs retain individually audited guards |

The route tree owns URL and composition. `TournamentDetailPage.tsx` owns the detail-level
session/access boundary, `getAdmin` query, header, and tab navigation; it is now a 160-line
coordinator. Workflows live under `tabs/` and supporting components. Overview, Activity and
recovery, Settings and destructive actions, Matches and standings, Participants and team
review, Format, and tournament lifecycle controls have focused owners. Participants
orchestration is 416 lines, roster list 289, and team readiness/review 132. Format draft,
preview, save, group assignment, stage generation/publication, and advancement live in
`tabs/TournamentFormatTab.tsx`; the five format editors/previews remain focused children.
The separate `TournamentFormatSummary` presents eligible, selected, reserve, invalid, and
bye counts. Shared DTO, label, field, clipboard, participant-row, and format helpers live
under `model/`, `components/`, `adapters/`, and focused tab folders. Format controls are 347
lines; group review 74, stage timeline 118, bracket preview 129, qualifier review 161. The
lifecycle header is 171 lines.

Legacy Room Tools keeps competitive selection queries/actions in
`src/features/admin/competitive/CompetitiveRoomWorkflow.ts`, split generation and team
identity/persistence in `src/features/admin/competitive/useLegacySplitWorkflow.ts`, and
roster mutations in `src/features/admin/players/LegacyRoomPlayerActions.ts`. The player
roster composition now delegates its desktop/mobile list to `PlayerRosterList` and its
edit/substitution workflows to `EditPlayerDialog` and `SubstitutePlayerDialog`; the
shared dialog field wrapper stays within the players domain. The former 778-line
`PlayerRosterSection` is now a 148-line coordinator, and the largest extracted owner is
276 lines. The 644-line page remains a named complex compatibility composition for room
selection, reactive room/player fallback reads, and cross-panel wiring. Query arguments,
callbacks, UI state reset, and error/toast behavior remain unchanged.

## Room player API ownership

`convex/players.ts` remains the compatibility facade for all 22 `api.players.*`
registrations and their validators. The architecture contract locks the names, kinds,
and validators, including the `normalizeAdminManualPlayerInput` helper re-export used by
existing tests and callers.

| Workflow                                                   | Handler owner                        | Main consumers and data                                                                                    |
| ---------------------------------------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Public roster reads and substitute choices                 | `playersQueryHandlers.ts`            | Room pages and roster tools; `players`, `rooms`, `bracketMatches`                                          |
| Public solo/team registration and registered-team identity | `playersRegistrationHandlers.ts`     | Room member forms and Team Management; `players`, `rooms`, `teamCatalog`, `mabarSettings`, `auditLogs`     |
| Admin candidate lookup and manual roster add               | `playersManualHandlers.ts`           | Participant Review and Manual Player Dialog; `profiles`, `memberDatabaseRows`, `players`, `auditLogs`      |
| Roster edits, validity, promotion, and substitution        | `playersRosterModerationHandlers.ts` | Tournament Management and Legacy Room Tools; `players`, `rooms`, `bracketMatches`                          |
| Split/reset, move, slot assignment, and reserve operations | `playersRosterAssignmentHandlers.ts` | Tournament Management and Legacy Room Tools; `players`, `rooms`, `brackets`, `bracketMatches`, `auditLogs` |
| Role/rank/manual-input normalization                       | `playersInput.ts`                    | Shared by candidate projection, manual entry, and registration                                             |
| Duplicate nickname check                                   | `playersSharedHandlers.ts`           | Registration and roster editing                                                                            |

The public form remains anonymous by design and retains the existing room registration
checks; the room-scoped solo and team submit paths retain the portal maintenance check.
Admin operations keep their existing `tournament_management` guard. The compatibility
`movePlayerToTeam` operation retains its generic session guard and `UNKNOWN` ownership
status. Pure capacity, substitution, move, slot, registration, and lock rules remain in
their existing focused helpers. This extraction changes ownership only; it does not
change room roster policy or tournament team generation.

## Room lifecycle API ownership

`convex/rooms.ts` remains the stable registration facade for five public queries, fifteen
public mutations, and the internal `autoCloseRegistrations` cron endpoint. Its captured
API contract locks endpoint names, kinds, validators, and existing helper exports.

| Workflow                                                  | Handler owner              | Consumers and guards                                                                                                              |
| --------------------------------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Room reads and media URL projection                       | `roomQueryHandlers.ts`     | Public pages, middleware, Jadwal, admin room management; `getRoomByCode` retains optional authenticated-member verification       |
| Create, update, status, registration, and scheduled close | `roomLifecycleHandlers.ts` | Admin room workflows; every public mutation retains `tournament_management`; cron remains `internal.rooms.autoCloseRegistrations` |
| Safe and cascade deletion                                 | `roomDeleteHandlers.ts`    | Admin room cleanup; existing capability guard and deletion scope retained                                                         |
| OG and winner image storage mutations                     | `roomMediaHandlers.ts`     | `RoomMediaFields`; capability guard and replacement/clear behavior retained                                                       |
| Defaults, sanitizers, sorting, latest selection           | `roomShared.ts`            | Room handlers and existing `rooms.test.ts` helper imports                                                                         |

`getActiveRooms` has no local caller found, and `getLatestActiveRoom` has a wrapper with no
observed invocation; both remain registered as `UNKNOWN` compatibility surfaces. Production
cardinality for room and valid-player collection queries is unmeasured. The image upload
mutations have no focused endpoint integration tests in this repository.

The existing cascade deletes audit logs, bracket matches, brackets, players, then the room.
Schema review found other room-linked tables (`roomCompetitiveSelections`,
`roomCompetitiveTeamGenerations`, `tournaments`, `tournamentResponses`, `matchAttendance`,
and `calendarEngagement`) that it does not address. Deletion behavior was retained during
this structural split; intended cleanup for those rows and server-side typed-code confirmation
remain unresolved before changing destructive semantics.

## Dependency map

```text
/admin/tournaments[/new|/$tournamentId|/rooms|/legacy|/legacy-tools]
  → page/route owner
  → local form, selection, and tab state
  → tournaments.list / roomOptions / getAdmin / previewStage / previewPermanentDelete / healthCheck
  → nav capability + frontend gate + Convex auth/capability guard
  → convex/tournaments.ts public facade
  → tournaments, rooms, players, roomCompetitiveSelections,
    tournamentParticipants, tournamentStages, tournamentMatches, teamCatalog, auditLogs
  → Dashboard, Bracket Match, member room, public tournament, profile consumers
  → tournament lifecycle, recovery, projection, access, route, and UI tests
```

`getAdmin` reads the tournament and room by ID; participants and stages by
`by_tournamentId`; matches by tournament and stage indexes; players by room ID/code;
team-generation rows by room; and audit rows by room plus creation time, capped before
return. `tournaments.list`, `dashboardSummary`, and `roomOptions` collect broad table
sets. Their production cardinalities are unknown, so do not add indexes speculatively.

The pure management core is split behind `tournament_management_core.ts`, which remains
the stable internal import facade. Participant projection/readiness, stage planning,
preview generation, lifecycle/runtime decisions, shared types, and preview fingerprints
live in `tournament_management_participants.ts`, `tournament_management_plan.ts`,
`tournament_management_preview.ts`, `tournament_management_runtime.ts`,
`tournament_management_types.ts`, and `tournament_management_preview_token.ts`.
The public Convex registrations remain in `tournaments.ts`; those paths and validators
are separately guarded by the architecture contract.

Shared tournament DB reads, row parsing, audit writes, and registration-state projection
live in `tournament_api_db.ts`; it uses the same indexes and the same function argument
values as the former module-local helpers. This is an internal module only and does not
add a client API path.

Public tournament standings, participant identity projection, and bracket projections
live in `tournament_public_projection.ts`. Admin, public, and room-scoped query handlers
continue to use the same output fields and visibility checks.

Match result, schedule, and correction logic lives in `tournament_match_handlers.ts`,
with its original validators in `tournament_match_args.ts`. `tournaments.ts` owns the
three public mutation registrations, so their `api.tournaments.*` paths remain stable.

Tournament creation and entrant synchronization live in
`tournament_registration_handlers.ts`; team generation lives in
`tournament_team_generation_handler.ts`. Their validators stay in adjacent argument
modules. Text validation and team roster/name helpers have focused owners shared by
these handlers and Tournament Management queries.

Tournament state transitions and stage start readiness live in
`tournament_lifecycle_handlers.ts` and `tournament_lifecycle_helpers.ts`; the canonical
registrations remain `tournaments.transition` and `tournaments.startStage`.

The list, dashboard summary, room options, and full admin detail queries live in
`tournament_admin_query_handlers.ts` with shared validators in
`tournament_admin_query_args.ts`. Their capability guards and result projections remain
unchanged. `getAdmin` reads tournament participants/stages/matches through tournament
indexes, room players through room ID/code indexes, team-generation rows by room, and
the latest 100 room audit rows before filtering to this tournament and returning 30.

Member/public tournament and bracket read handlers live in
`tournament_public_query_handlers.ts`; their public query names and privacy filters are
kept in `tournaments.ts` as registrations. The room bracket query still exposes only
published stage data and strips internal identity status from participant rows.

Format save, stage preview, manual group assignment, and stage apply live in
`tournament_stage_management_handlers.ts`. Their validators live in
`tournament_stage_management_args.ts`; preview fingerprints, stale revision checks,
stage locks, match creation, and audit writes remain unchanged.

Stage health diagnostics and premature-stage repair live in
`tournament_stage_recovery_handlers.ts`; the existing `healthCheck` and `repairStage`
registrations remain in the public facade. The repair dry run, completed-match block,
and audit record are retained.

Round Robin advancement preview/confirmation and stage publication live in
`tournament_stage_handlers.ts`, with validators in `tournament_stage_args.ts`. Their
public registrations remain `tournaments.previewAdvancement`,
`tournaments.confirmAdvancement`, and `tournaments.publishStage`. Advancement keeps the
same standings, tie resolution, per-group qualifier counts, seeding, revision checks, and
downstream-stage lock checks; publication keeps the same capability admission, roster
readiness checks, draft-to-ready transition, and audit write. These are handler owners,
not new public Convex modules.

The destructive delete plan and cascade are isolated in `tournament_delete_handlers.ts`
with validators in `tournament_delete_args.ts`. The preview token, result blockers,
preserved room/member data, existing child read paths, and deletion order are unchanged.
The pure competitive-result predicate is shared by deletion planning and stage
application through the management core.

The delete preview collects the global `teamCatalog` only to report its preserved count.
Its production cardinality is not measured; retain this behavior unless growth data
justifies a narrower count path.

Tournament schedule/name settings and the future-event archived-room repair are owned
by `tournament_room_admin_handlers.ts`; validators live beside them. Existing session
checks, input validation, room/tournament writes, dry-run report, and audit events are
preserved. This module does not grant a new admin capability.

Generated team-name preview/regeneration and individual participant identity repair live
in `tournament_identity_admin_handlers.ts`. Their read/write guards, tournament mode
checks, match-result locks, dry-run summary, revision update, and audit events stay in
the handler owner; the public API names and validators are unchanged.

The member room reads tournament participation and published bracket projections.
Public tournament and participant pages read `getPublic`; Dashboard reads
`dashboardSummary`; Bracket Match shares tournament list/detail/stage operations.
These cross-domain consumers make each `api.tournaments.*` registration and validator
a compatibility contract.

The room's member registration card now has a focused owner at
`src/features/tournament-participation/TournamentParticipationCard.tsx`; its DTOs are
in the adjacent `types.ts`. The route keeps the same card composition and passes the
same room, room code, and match list. The card owns its reactive participation and
member-picker queries plus solo, party-preference, and leave mutations. This is a
feature owner. Party registration requires team mode, the persisted room toggle, an
open tournament lifecycle state, and an open room. The member UI hides party and join
controls when either lifecycle closes; the backend applies the same checks. Tournament
Lifecycle controls now use `tournaments.transition`, which writes room registration and
tournament state together. Team generation requires both tournament and room
registration to be closed. Draft tournaments must pass registration close before Ready.

Published member brackets are rendered by
`src/features/tournament-participation/TournamentMemberBracketSection.tsx`. The room
page retains the canonical `getPublishedBracketForRoom` subscription and owns the
loading/published/unpublished and legacy fallback precedence; the component owns stage
selection and bracket projection for the selected published stage.

The persisted room bracket display lives in `src/features/room-bracket/`: the outer
section owns public state and board/list selection, `RoomMatchList` owns the expanded
match list and roster presentation, and `RoundRobinEmbeddedPublic` owns standings and
round rows. `RoomRegistrationPage` retains the room/player/bracket subscriptions and
composes these features under `PlayerBadgesProvider`.

The public `Daftar Player` roster is owned by
`src/features/room-participants/PublicParticipantList.tsx`. Its shared opponent lookup
is the pure helper `src/lib/room-match-utils.ts`, also used by the member confirmation
and share card.

The `/room/$roomCode` route is a thin URL and metadata shell. It passes the path code to
`src/features/room/RoomRegistrationPage.tsx`, which owns the existing public room
queries, registration form, member access gate, attendance/calendar content, and
composition of the focused room features. The page is bounded at 700 lines as a complex
orchestration owner; the route is bounded at 250.

## Capability audit

`requireAdmin` proves the session and active access row, but it does not prove that the
admin owns the feature capability. The current inventory is:

- Seven operations accept `tournament_management` or `bracket_match` because both domains
  use them.
- Twenty-two operations require a specific capability (`dashboardSummary` uses
  `dashboard`; the other 21 use `tournament_management`).
- No `api.tournaments.*` operation relies only on generic `requireAdmin`.
- Three public/runtime operations have no admin guard.
- One published room projection applies the verified-member policy.

The detail, creation, and hidden legacy-tools pages admit their query owners only after
`tournament_management` resolves. All Tournament Management operations now use the
corresponding backend capability; unrelated active admins are rejected from room-option
reads and lifecycle mutations, and tournament managers retain authorized readback.
`listTournamentBracketsForRoom` is retained for compatibility and accepts either its
Tournament Management or Bracket Match capability. All ten `competitive_selection.*`
operations used by Legacy Tools and all room mutation endpoints now require
`tournament_management`. The active `players.*` operations used by Legacy Tools and
Participant Review also require that capability. Public room/player projections remain
available to member routes. The uncalled `players.movePlayerToTeam` compatibility
mutation remains UNKNOWN with its existing generic guard pending caller evidence.
`auditLogs.listAuditLogsByRoom` requires `tournament_management`; the shared
`auditLogs.createAuditLog` writer accepts `tournament_management` or `bracket_match`.

## Lifecycle and data ownership

`admin-contracts.md` owns the durable tournament snapshot and source-of-truth policy:
Profile owns current member preferences; Player owns the room registration snapshot;
Tournament owns configuration/lifecycle; `tournamentParticipants` owns generated
entrant/team identity and roster; catalog identity includes the canonical logo; stages
and matches own competitive topology/results/locks. The Tournament Lifecycle header
closes or opens registration through the tournament state machine, updating its linked
room and tournament status in one mutation. Member join checks both states. Room summary
and profile projections treat a non-open tournament state as closed even if a legacy
room row says open.

Remaining evidence-backed behavior limits:

- Party preference is a deterministic best-effort placement hint. It can move a
  duplicate-role player only when team size, core-role coverage, and rank gap stay
  within the baseline result; it does not guarantee every requested pairing.
- The direct fallback generator now uses a valid secondary role when the primary role
  is not competitive. The core generator still prioritizes the primary role for players
  with two valid roles; full alternate-role optimization remains future work.
- Generated tournament roles are persisted in the optional
  `tournamentParticipants.rosterRoleAssignments` snapshot. Admin, room-member, and Profile
  projections read that source; legacy team rows without the snapshot remain readable and
  display the role as unavailable. `players.assignedRole` remains a separate room split
  field and is not a valid substitute.
- The Profile projection excludes cancelled players and completed/archived tournaments,
  and updates reactively from indexed member player rows and tournament participant rows.
  A room registration is still room-scoped; if multiple tournaments share one room,
  the current schema cannot distinguish which tournament the player joined.
- The new `listMemberPickerOptions` query collects all profiles before limiting options.
- The detail standings table renders the losses value twice before points, despite one
  Losses column. Keep this display correction out of the architecture movement.

These items do not belong in an architecture-only extraction. Resolve them through
separate behavior changes with focused regression tests.

## Extraction and compatibility rules

- Keep all public function registrations, names, argument validators, and
  `api.tournaments.*` paths in `convex/tournaments.ts`.
- Extract plain domain logic into internal modules that do not import the facade.
- Keep each tab owner responsible for one complete workflow and retain state across
  existing tab switches where the current page does.
- Keep query owners behind the same capability boundary during architecture work.
- Do not alter schema, lifecycle, permissions, team generation, identity, or member
  display while moving files.
- Current detail extraction baseline at `592e33a`: 3,225 lines before and 2,925 after
  moving Overview and its DTO types. The Participants, Format, lifecycle, and final
  format-tab extraction leave `TournamentDetailPage.tsx` at 159 lines and
  `tabs/TournamentFormatTab.tsx` at 499. The page coordinator owns access, query, header,
  and tab composition; the format tab owns draft state and its complete workflow. The
  tournament API facade and public registrations remain unchanged. Feature owners target
  500 lines, with a 700-line orchestration ceiling and no handwritten files at 1,000
  lines. The player admin feature exposes `ManualPlayerDialog` from its domain entrypoint
  for Tournament consumers; consumers do not import that feature's component file directly.

## Verification

Focused UI/access checks:

- `TournamentManagementAdmission.lifecycle.test.tsx`
- `TournamentRecoveryPanel.test.tsx`
- `admin-competition-architecture.test.ts`
- `tournament-management-ui.test.ts`
- `tournament-ui-hierarchy.test.ts`
- `tournament-runtime-ui.test.ts`
- `tournament-recovery-ui.test.ts`

Behavioral suites include `tournaments.integration.test.ts`,
`tournament_runtime_lifecycle.test.ts`, `tournament_schedule.test.ts`,
`tournament_recovery.test.ts`, `tournament_team_readiness.test.ts`,
`tournament_participant_projection.test.ts`, and `bracketAccess.integration.test.ts`.
Some tests inspect implementation source text directly; update those assertions to
follow the new owner when the associated workflow moves, while retaining behavior tests.
