# Tournament V2 — AS-IS Audit

**Audit baseline:** `45319871e0a7046623ac2a795d5cf9174ae51b46` (`production/plp-canonical`, 2026-10-10). The initial worktree was clean. This document is source and checked-in-history evidence, not a live production database inventory.

## Evidence labels

- **CONFIRMED USER REQUIREMENT** — explicitly stated for V2 in the request.
- **EXISTING CODE EVIDENCE** — observed in this checkout or its architecture records.
- **RECOMMENDATION** — proposed V2 treatment, not an implemented contract.
- **OPEN DECISION** — needs product or authorized data evidence before implementation.

## Existing screens and routes

| Section | Route | Current owner and behavior |
|---|---|---|
| Tournament Management | `/admin/tournaments` | `TournamentListPage`; lists canonical tournament records. |
| Tournament Management | `/admin/tournaments/new` | `TournamentNewPage`; chooses an existing room, then creates a tournament attached to it. It does not create the room/event as one workflow. |
| Tournament Management | `/admin/tournaments/$tournamentId` | `TournamentDetailPage`; composes Overview, Activity, Settings, Matches, Participants, and Format workflows. |
| Tournament Management | `/admin/tournaments/rooms`, `/legacy` | `RoomManagementPage`; separate room creation/configuration and a compatibility alias. |
| Tournament Management | `/admin/tournaments/legacy-tools` | Hidden `LegacyRoomToolsPage`; room-level roster, competitive selection, Split Team, and related compatibility work. |
| Bracket Match | `/admin/bracket-match` | `BracketMatchSection`; selects canonical tournament/stage or legacy room-bracket source. |
| Bracket Match | `/admin/bracket/$roomCode` | Selected-room legacy composition; retains room/player/bracket/tournament subscriptions and historical controls. |
| Member/public | `/room/$roomCode` | Room registration and participant page; composes registration, published bracket, public roster, and related room features. |
| Member/public | `/tournament/$tournamentId`, `/tournament/$tournamentId/player/$participantId` | Canonical tournament and participant views. `/history` combines legacy history rows with canonical tournament history projections. |

**EXISTING CODE EVIDENCE:** The admin navigation has distinct `Tournament Management` and `Bracket Match` entries and capability boundaries. The canonical bracket page has a source selector (`Tournament Aktif` / `Bracket Legacy`). The existing create form selects a room, participant mode, team size, and format; current room and tournament work is split across different screens. The create form also uses native `<select>` controls even though `SoftSelect` is documented as the PLP select reference.

The current create-form preset list includes Single Elimination, Double Elimination, Round Robin, Round Robin → Single, Round Robin → Double, Group Stage → Single, Group Stage → Double, and Custom Stages. V2 should use the confirmed Round Robin → Elimination stage plan; do not treat the older group-stage labels as equivalent without checking their persisted stage configuration.

**CONFIRMED USER REQUIREMENT:** V2 keeps the two admin sections distinct and connected through the same canonical tournament/team/match records. The redesign may replace these page structures; `AdminShell` and unrelated admin sections stay compatible.

## Current business workflow

1. An admin creates or edits a room under room management, including schedule, registration deadline, capacity and room status.
2. An admin opens the tournament creation page, selects an existing room, and creates a tournament record with participant mode, team size and format preset.
3. A member registers on the room page. Existing paths support solo and team/party behavior; room registration is also an anonymous public form. Member-scoped tournament participation APIs separately support authenticated participation.
4. Room player rows snapshot nickname, rank/stars, roles and profile linkage. Registration and the linked tournament lifecycle are now synchronized for open/close transitions.
5. Admins review room participants, run competitive selection or team generation, then configure tournament stages and publish/start them.
6. Bracket Match chooses either canonical stages/matches or a room-scoped legacy bracket. Result, schedule, standings and advancement read back reactively from their owning records.
7. Completed history can come from `playerTournamentHistory` / `playerMatchHistory` legacy rows or from canonical tournament participants, stages and matches.

**EXISTING CODE EVIDENCE:** `docs/architecture/tournament-flow-baseline.md` documents authenticated member participation, existing party compatibility, room-player snapshots, canonical tournament team projection and the more recent synchronized lifecycle behavior. The current generated roster stores tournament-scoped `rosterRoleAssignments` optionally; older team participant documents remain readable without it.

## Canonical and legacy ownership

```mermaid
erDiagram
  rooms ||--o{ players : registration
  rooms ||--o{ tournaments : linked_event
  tournaments ||--o{ tournamentParticipants : entrants_or_teams
  tournaments ||--o{ tournamentStages : stages
  tournamentStages ||--o{ tournamentMatches : matches
  rooms ||--o{ brackets : legacy_brackets
  brackets ||--o{ bracketMatches : legacy_matches
  players ||--o{ tournamentParticipants : roster_or_source
```

History tables are separate read-model records with their own profile/tournament references; this diagram does not claim a direct room-to-history foreign key.

| Record family | Current source of truth | Compatibility implication |
|---|---|---|
| Room identity, schedule, registration deadline/status and legacy registrations | `rooms`, `players` | Older player rows can have `roomCode` without `roomId`; optional fields intentionally preserve old documents. `rooms.maxPlayers` is not currently a 5-player team-capacity field. |
| Canonical tournament | `tournaments`, joined by `roomId` | Schema supports more than one tournament per room. Do not assume a one-to-one mapping from current rows until the live inventory is checked. |
| Canonical entrant/team and roster snapshot | `tournamentParticipants` | Stores individual/team identity, status, seed/group, optional catalog identity, roster player IDs, and optional assigned-role snapshots. |
| Canonical stages and matches | `tournamentStages`, `tournamentMatches` | Stage order/config/revision and match schedule/results/graph links are canonical for the new tournament engine. |
| Legacy room bracket | `brackets`, `bracketMatches` | Room-scoped records remain authoritative for the old bracket workflow. `bracketMatches` persists winner and loser destinations, including the lower bracket and grand final. |
| Legacy and canonical member history | `playerTournamentHistory`, `playerMatchHistory`, plus canonical tournament projection | History is a separate projection/read model. It must not be silently replaced with active participation state. |

**CONFIRMED USER REQUIREMENT:** Preserve each historical data family, including valid competitive results, and do not assume every event follows one model.

**EXISTING CODE EVIDENCE:** `convex/schema.ts` explicitly describes tournament tables as additive alongside the old room bracket tables. `docs/architecture/player-history.md` says the member history projection reads both `playerTournamentHistory`/`playerMatchHistory` and canonical `tournamentParticipants`/`tournaments`/`tournamentStages`/`tournamentMatches`. `src/lib/tournament-bridge.ts` adapts canonical match records to the existing bracket-board presentation.

## Historical records and compatibility map

This is the most specific classification supported by checked-in evidence. It does **not** assert current production row counts or prove that a named room has no additional canonical tournament attached.

| Requested record | Checked-in evidence and likely legacy path | Current classification confidence | V2 treatment |
|---|---|---|---|
| Season 1 / Turnamen 1 | `convex/seedData.ts` includes a finished `afterbedtimemabar` room and finished single-elimination legacy bracket. `playerHistoryAdminHandlers.ts` maps this room code to `Turnamen 1` and has the S1 Final MVP compatibility rule. Backfill reads room, `players`, `brackets`, and `bracketMatches`, then writes history rows. | **Legacy room/bracket source confirmed in checked-in fixtures and read code.** Live canonical attachment/count is unknown. | Keep the original room, player, bracket, match and history reads available; do not rewrite results to canonical records without a verified row mapping. |
| Season 2 | `convex/seedData.ts` includes a finished `pakloginpakseason2` room and finished double-elimination legacy bracket. `playerHistoryAdminHandlers.ts` uses that code for Season 2 label and compatibility awards. | **Legacy room/bracket source confirmed in checked-in fixtures and read code.** Live canonical attachment/count is unknown. | Keep original room/bracket graph and history paths. Preserve hard-coded historical award interpretation until its data is explicitly reviewed. |
| 1vs1 Tournament | The canonical model supports `participantMode: individual`, player-sourced tournament entrants, and individual tournament pages. No named 1vs1 event or room code was found in checked-in tournament/history records searched for this audit. | **Unknown.** Model support is not proof of where this historical event is stored. | Inventory the live room, player, bracket, canonical tournament and history rows before choosing an adapter. Never convert it to 5-player teams. |
| Friendly Match | `brackets.mode` accepts `Friendly Match List`; the checked-in named Season 1/2 seed brackets are elimination formats. No exact named Friendly Match event was found in the checked-in source search. | **Legacy bracket format supported; specific event record unknown.** | Preserve room-scoped match-list records and their ordering/results; determine if any are published before retiring legacy reads. |
| Any other published tournament | Canonical public tournament/bracket projections exist; legacy public bracket listing also remains registered. | **Mixed population is expected; exact live inventory unknown.** | Classify each event from linked IDs and actual table presence, not from display name, route, or status label alone. |

**OPEN DECISION / REQUIRED EVIDENCE:** The bounded production row inventory is now recorded in [14-PRODUCTION-COMPATIBILITY-MANIFEST.md](14-PRODUCTION-COMPATIBILITY-MANIFEST.md). It verifies current room↔tournament links, bracket/match counts, registration aggregates and direct history-table counts, without exposing member identifiers. Event-owner mapping for the separately named 1vs1 and Friendly Match records remains unresolved; the two checked-in seed events are not substitutes for that mapping.

## Team generation and rank evidence

- `src/lib/branded-teams.ts` defines 40 stable PLP team identities; logo paths resolve under `/public/team-logos/`. `tournamentParticipants.catalogIdentity` snapshots the chosen identity for canonical team records.
- Canonical generation reads eligible room players, uses role and rank inputs, and writes team participants. `rosterPlayerIds` and `rosterRoleAssignments` are tournament-scoped snapshots.
- `convex/competitiveSelectionModel.ts` defines a tier score and `getFinalCompetitiveRankScore(baseRankScore, rankStars) = baseRankScore * 10000 + rankStars`.
- The tournament fallback input in `convex/tournament_team_helpers.ts` currently keeps base `rankScore` and `rankStars` separate. `convex/competitiveTeamGeneration.ts` totals teams using `rankScore` while rank stars also participate in ordering. Saved selection and direct fallback inputs therefore need one implementation-level reconciliation before the V2 balancer is declared canonical.
- Role fallback and role-coverage logic exists; generated tournament roles are persisted in an optional `rosterRoleAssignments` snapshot. `players.assignedRole` is a separate room Split Team output and is not a safe substitute.

**CONFIRMED USER REQUIREMENT:** Later implementation uses rank tier and stars, a single justified scoring contract, role coverage for EXP/Jungle/Mid/Gold/Roam, deterministic assignment and registration-closure snapshots. No unsupported role assignment without an explicit audited exception.

## Redundant and overlapping implementations

- **EXISTING CODE EVIDENCE:** Room creation/configuration and tournament creation are separate pages even though both configure one event. This is direct workflow duplication that the single V2 create flow should remove.
- **EXISTING CODE EVIDENCE:** Room-level Split Team/competitive selection and canonical tournament team generation both produce team-like outputs, but they read and persist different records and are not yet interchangeable. Retiring one requires proving which non-tournament Mabar and historical workflows still depend on it.
- **EXISTING CODE EVIDENCE:** Legacy room brackets and canonical tournament stages have separate backend models and admin editors. `src/lib/tournament-bridge.ts` shares a canonical-board projection with the bracket visual, but does not make the two persisted match graphs identical.
- **EXISTING CODE EVIDENCE:** Room registration and tournament lifecycle have separate stored status fields. A later checkpoint synchronized them through one mutation after mismatches were observed. V2 should remove duplicated edit ownership while preserving compatibility projections.
- **RECOMMENDATION:** Treat the new event wizard and two-section admin workspace as replacement owners. Keep old API facades/read adapters until caller, record and permission parity is proven; do not label the distinct legacy data paths as safe-to-delete code based only on visual overlap.

## Bracket components and algorithms to preserve

- The legacy graph is persisted as `brackets`/`bracketMatches`; `convex/brackets.ts` preserves stable `api.brackets.*` registrations and its graph owners handle winner/loser advancement, BYE propagation and recursive reset.
- **Verified gap:** the current canonical double-elimination plan explicitly disables `grandFinalReset` and builds one Grand Final. V2's locked rule requires a conditional reset match when the lower-bracket champion wins Grand Final 1; preserve the existing result and history while adding that new-event graph behavior.
- Legacy render owners: `BracketBoardView`, `LegacyBracketMatchCard`, `LegacyRoundRobinEditor`, and `LegacyDoubleElimEditor`.
- Canonical render owners: `TournamentBracketPanel`, `TournamentBracketBoard`, and `src/lib/tournament-bridge.ts`. The existing board supports standings, round/group ordering, tournament match cards and the existing elimination graph display.
- Canonical `tournamentMatches` use `matchKey`, `nextMatchKey`/`nextSlot`, and `loserNextMatchKey`/`loserNextSlot`; legacy matches use document IDs for corresponding feeder links.
- Current Round Robin advancement orders standings by points, wins, head-to-head, score difference and game wins, with stable participant-ID ordering for display. A tie at the qualifying boundary can block advancement for explicit resolution. Preserve that behavior unless a reviewed policy changes it.

**CONFIRMED USER REQUIREMENT:** Keep the tournament-style bracket graph, match connections, rounds, standings, upper/lower bracket, grand final and advancement semantics. Redesign surrounding workflow and controls; change board presentation only for a proven usability or responsive defect.

## Permission, deletion and compatibility risks

- `tournament_management` owns management actions; `bracket_match` owns the bracket section. Shared tournament APIs explicitly allow either capability where both sections use them. Preserve capability checks at both frontend admission and Convex function boundaries.
- Public `api.tournaments.*`, `api.brackets.*`, `api.rooms.*`, and `api.players.*` paths/validators are tracked compatibility contracts. Extracted handler ownership does not make an endpoint safe to rename/remove.
- Existing room deletion cascade covers audit logs, bracket matches, brackets and players but architecture evidence calls out other room-linked tables it does not clean (`roomCompetitiveSelections`, `roomCompetitiveTeamGenerations`, `tournaments`, `tournamentResponses`, `matchAttendance`, `calendarEngagement`). V2 must not rely on that cascade for a permanent-delete contract without a new impact plan.
- Existing lifecycle state is split between tournament status and room registration fields; prior regressions proved those values could disagree. Synchronized transitions exist now, but V2 should define one authoritative owner and a compatibility projection.
- The live production inventory and authenticated production smoke status are not established by local architecture documents. Do not describe production behavior as verified based on local tests.

## Discovery limits

**EXISTING CODE EVIDENCE:** The repository `AGENTS.md` was read. No separate `/Users/masjak/AGENTS.md` or `agent_rule.txt` was found. The Codebase Memory MCP `list_projects` and focused `search_graph` calls did not return within bounded waits; no reindex was triggered. Local source and existing architecture documents were used as the fallback.

**OPEN DECISION:** The production record inventory is now complete for the enumerated room, tournament, player, selection/generation, response, bracket/match and history tables. Vercel production deployment SHA and feature-preview environment binding remain unknown. No tests, production writes, application-code changes or deployments were performed during the source/documentation audit.

## Verified production inventory — 2026-10-10

A bounded, read-only inventory was completed against the explicitly named production Convex deployment `mellow-ermine-742`. It enumerated all six room records, all eleven canonical tournament records, the single legacy bracket, room registration aggregates, canonical participant/stage/match aggregates, and both history tables. No member names, member IDs, contact fields, or profile values were returned; no production writes occurred. See [14-PRODUCTION-COMPATIBILITY-MANIFEST.md](14-PRODUCTION-COMPATIBILITY-MANIFEST.md) for the scrubbed event/record map.

Verified findings that supersede the earlier unknown inventory labels:

- Season 1 source room `afterbedtimemabar` exists with 50 player rows and 10 distinct mutable room-team names. There is no canonical tournament, legacy bracket/match, or direct history row for that room in the current production tables.
- Season 2 source room `pakloginpakseason2` exists with 20 player rows and 13 distinct mutable room-team names. It has one finished legacy Double Elimination bracket with 30 finished match rows and one Grand Final. There is no canonical tournament or direct history row for the room.
- Eleven canonical tournaments are attached to three rooms; multiple tournament records share the Season 3 room, so a one-tournament-per-room assumption is disproven by production data.
- Individual-mode records exist under `turney17agus`; one is a completed 64-player single-elimination event and another archived Round Robin → Single event has 2,079 scheduled-status matches with no results or `scheduledAt`. Their identity as the separately named historical “1vs1 Tournament” remains unconfirmed.
- No record named or formatted as Friendly Match was found in the complete room/tournament/bracket inventory. The archived `2dogru` room is a rematch/Mabar with 35 players but has no tournament/bracket record; do not relabel it as Friendly Match without evidence.
- `playerTournamentHistory` and `playerMatchHistory` are empty in this production snapshot. This is not proof that current canonical/history projections are correct; preserve the source records and verify display routes separately.

Production deployment SHA and Vercel Preview-to-staging environment binding remain unverified. The staging Convex deployment `hardy-panther-832` was reachable and returned a separate database table set; none of the six production room codes were present there. This confirms backend data isolation only, not that a Vercel feature preview targets staging.

## Verified bracket integration findings — 2026-10-10

- TeamLogo accepts stable TeamIdentity objects and has 24/36/48px standard sizes. Canonical participant snapshots exist; the resolver still has a display-name fallback for historical rows.
- BracketBoardView can render identity snapshots, inline schedule inputs and team activation callbacks. The legacy BracketAdminSection wires team activation to TeamLineupSheet; the callback contract passes a name, not a participant ID.
- Canonical admin Round Robin match cards show logo snapshots, but standings currently render names without logos. Canonical admin elimination rendering passes identities into BracketBoardView but does not wire roster activation.
- Canonical member elimination rendering passes identity snapshots but no roster callback. Its Round Robin match rows show logos, but the inspected member component does not render standings or roster popup data.
- The legacy TeamLineupSheet filters by room player team_name. It displays nickname/name/rank/role/status, but not rank stars/captain; it has Escape/body-scroll handling and lacks focus trapping/return-focus behavior in the inspected source.
- Admin getAdmin team-candidate projections include roster IDs and assigned-role snapshots but omit rank stars in the safe roster member projection. Public bracket projections include team identity and scheduledAt but no roster rows.
- The public projection sends scheduledAt, but the frontend tournament bridge types/mapping omit it; inspected canonical admin/member bracket owners therefore have no schedule rendering path through that bridge.
- Canonical schedule and result mutations exist and audit writes. Both currently require tournament_management; ordinary schedule edits reject finished matches. There is no canonical preview scheduler wired in the inspected Bracket Match owner. The legacy auto-scheduler is a direct-write, room-scoped helper with fixed round/day behavior.
- Canonical winner/loser propagation fills downstream participant IDs without changing scheduledAt. This is reusable behavior to preserve, not proof of full schedule UI integration.

These are local source findings only. No live schedule, roster, permission, or public/member end-to-end flow was exercised.
