# Player History

## Boundary and callers

`convex/playerHistory.ts` is the stable `api.playerHistory.*` facade. Its eight
registered endpoints and validators are frozen in
`convex/fixtures/playerHistory-api-contract.json` and checked by
`convex/apiFacade.contract.test.ts`.

| Owner                            | Responsibility                                                                                   | Current callers                                                                             |
| -------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `playerHistoryMemberHandlers.ts` | Calendar engagement write/summary and legacy member history aggregate                            | `RoomAddToCalendarButton`; no static caller found for the admin summary or legacy aggregate |
| `playerHistoryPageHandlers.ts`   | Authenticated paginated `/history` query orchestration                                           | `src/routes/history.tsx`                                                                    |
| `playerHistoryProjection.ts`     | Cursor validation, indexed legacy page reads, canonical tournament/match projection and ordering | `playerHistoryPageHandlers.ts`                                                              |
| `playerHistoryAdminHandlers.ts`  | Legacy backfill, unmatched-history review, manual linking and ignore                             | No static frontend caller found; keep these APIs until runtime reachability is established  |

`playerHistoryHandlerTypes.ts` contains only handler argument shapes. Handler
modules never register Convex endpoints or import their facade. The facade keeps
all public `api.playerHistory.*` paths, argument validators and helper exports.

## Identity, data, and access

- `/history` uses `getPlayerHistoryPage`. It derives the profile from the
  authenticated, verified member session and ignores the deprecated optional
  `clerkUserId` argument for ownership.
- `getPlayerHistory` remains for compatibility and returns its established
  empty result shape when the authenticated member has no profile.
- `logCalendarEngagement` derives the Clerk subject from the session.
- Calendar summary, backfill, unmatched-player listing, linking, and ignore
  operations call the admin authorization guard before accessing data.
- Legacy history rows live in `playerTournamentHistory` and
  `playerMatchHistory`. Member pagination uses profile plus descending creation
  time and deterministic-key indexes. Canonical tournament history derives from
  `tournamentParticipants`, `players`, `tournaments`, `tournamentStages`, and
  `tournamentMatches`; room fallback reads an indexed player set for the member's
  owned rooms.
- Active Profile tournament cards belong to
  `tournamentParticipation.listMyActiveTournamentParticipations`, not this
  history projection. Completed-history and active-participation logic must not
  become parallel sources of truth.

## Known compatibility and query limits

The paginated member path reads bounded legacy pages and retains the old query
for existing clients. Canonical projection cardinality depends on the member's
linked tournaments, each tournament's participants, stages, and matches. The
existing tests cover ordering, cursor validation, ownership, duplicate identity
fail-closed behavior, and reactive canonical lifecycle/result changes.

The admin calendar summary collects the full `calendarEngagement` table; unmatched
review collects all profiles; backfill collects all profiles for at most two
legacy room codes; manual linking currently scans all `playerMatchHistory` rows
before filtering by tournament and deterministic-key suffix. These are existing
behavior and performance risks, not changed by the facade split. In particular,
`playerMatchHistory` has no tournament index. Optimize only after proving these
admin workflows remain active and defining their expected cardinality.

Canonical completed team history currently appears as room-level history when a
generated team has no direct `sourceProfileId` relation. The existing canonical
history tests preserve this behavior. A future improvement can derive membership
from the generated team's roster, but it must preserve ambiguity and privacy
guards and must not add a synchronization write. This is separate from active
Profile tournament projection.

## Regression gates

- API names, kinds, validators, and exports: `convex/apiFacade.contract.test.ts`.
- Member identity and verified-profile guards: `convex/memberIdentityGuard.test.ts`.
- Admin guards: `convex/adminMutationGuard.test.ts`.
- Pagination, canonical projection, lifecycle changes, and access control:
  `convex/integration/playerHistory.*.test.ts`.
- Route loading, error fallback, and bounded pagination: `src/lib/history-route-safety.test.ts`.
- Facade and owner size/import boundary: `scripts/architecture-contract.test.ts`.
