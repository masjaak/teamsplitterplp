# Admin and tournament contracts

## Ownership and boundaries

Routes define URL, auth/access boundary and page composition. Domain UI belongs in
`src/features/admin/<domain>/`. Share code only between two independent consumers.
Frontend/backend capability vocabulary is owned by `src/lib/admin-capabilities.ts`;
`convex/admin_auth.ts` reexports it. Aliases retain URLs and compose the same feature.
`ADMIN_NAV_GROUPS` owns each section's route-to-capability mapping. The shared shell resolves
canonical routes, active aliases, and nested paths before mounting page content; each private
backend endpoint must enforce the same capability. Routes such as Admin Inbox can instead use
an explicit ownership policy. Shared shell subscriptions must wait for resolved domain
capability; the review pending count is private to `review_approval`.
Dashboard's query ownership and capability-aware Legacy Tools reuse are tracked in
`admin-dashboard.md`; a shared component must not mount a private child query unless the
active route grants that query's backend capability.
Session focus, visibility resume and online recovery revalidate admin access without
remounting healthy feature editors or file inputs. Only a changed session identity
resets feature drafts. Recovery may restart header/notification reads and retry failed
capability boundaries; expiry and revoked capabilities still remove protected content.
Review moderation rows, counts and filters derive from the reactive query. A mutation
acknowledgment is validated before success feedback; it must not install a permanent
local override that can mask later hide/reject/block readback.
Community image uploads write the selected storage ID through their upload mutation;
metadata saves may retain that ID only until a changed canonical image URL is read back.
Community Settings remains `ACTIVE_BROKEN` in production until upload, persistence,
admin readback, refresh and render are authenticated end to end; evidence and local test
limits are in `admin-community.md`.
Convex public module/function paths are compatibility contracts: extract plain internal
handlers, retain registrations, validators, auth and public names at original entrypoints.
Internal logic must not import the public facade.

Handwritten route target is 250 lines, domain component/module 500, complex orchestration
700. Warn at 800 and fail new files at 1,000. Generated/vendor/static datasets are excluded.
Existing exceptions require a named responsibility and evidence; a renamed giant is not
decomposition. Public green surfaces require explicit compatibility proof before extraction.
Database Member workflow ownership and state lifetimes are specified in
`admin-member-database.md`; import state must survive tab switches. All private import,
row, export, audit and claim-review entrypoints enforce member_database; the three
authenticated member link entrypoints retain their member ownership policy.
Import metadata follows `preview → imported | failed`; only preview imports accept
chunks/finalization, and failure recording preserves already-imported terminal state.
Member Verification query/workflow ownership and state lifetimes are specified in
`admin-member-verification.md`; independent counts and rows need no cardinality
match, and invitation state/subscriptions survive internal view switches. Every
active verification/invitation/claim frontend operation enforces member_review at
its registered API boundary; shared member/internal/Hermes helpers retain their
own trust boundary. Uncalled compatibility APIs need proven ownership before changes.
Team Management aliases import one bounded feature; query/toggle/loading timer
lifetimes and catalog snapshot compatibility are specified in admin-teams.md.
The active catalog toggle enforces team_management at its API boundary; public
settings/catalog helpers and uncalled sync compatibility keep their trust policy.
Legacy bracket format renderers share one match editor. Draft identity, conditional
mounts and explicit scheduling ownership are specified in admin-bracket.md; result
changes never trigger scheduling. Public board components and registered API paths
retain their compatibility contracts.
Canonical Bracket Match selection, builder state and stateless board projection have
distinct owners. Preserve preview cancellation, revision/token usage, source reset,
stage-switch clearing and partial publication recovery as specified in admin-bracket.md.
Selected-room Bracket Match receives the route code explicitly; its bounded domain
owner retains combined loading, indexed subscriptions, child state and mount-time actor.
Bracket routes admit domain subscriptions only after bracket_match resolves. Shared
tournament list/detail/preview/apply/publish/start, canonical match result/schedule/
correction/advancement operations, and legacy reset accept the explicit OR set
tournament_management or bracket_match. This grants only the listed match operations,
not event registration, roster or format configuration. Legacy editing and private
attendance/RSVP detail require bracket_match. Shared guards preserve the bound session
and actor. `bracketAccess.integration.test.ts` verifies a bracket-only operator can
schedule, submit and correct a canonical match while remaining denied format changes.
AdminSearch subscribes to tournament entities only for explicit Tournament Management
or superadmin access. Revocation stops subscriptions; granted refresh preserves drafts.
`scripts/architecture-contract.test.ts` also checks query-owner admission before
Tournament Management subscriptions and exact backend grants for the audited Bracket
APIs.
Analytics admin APIs use the `analytics` capability. Its public map projections and
city-name drilldown remain public, while the census and snapshot cardinality, snapshot
lifecycle, and privacy boundary are recorded in `admin-analytics.md`.
Admin login, session, invitation, account, and access ownership plus the bounded PIN
attempt read are recorded in `admin-auth.md`; keep registered `api.auth.*` paths and
validators in the facade.
Announcements route, action-to-internal capability checks, indexed history projections,
public notification consumers, and the proven duplicate-key count-response defect are
recorded in `admin-announcements.md`. Keep the existing `api.push.*` registrations and
member notification payloads stable; its shared `notifications.ts` backend decomposition
waits until Inbox, profile moderation and invitation consumers are mapped.
Legacy Bracket registrations/validators/guards stay at api.brackets.*; policy, public
queries, lifecycle, builder, match operations and mutually recursive graph helpers have
plain internal owners. Preserve schedules, BYE resolution and reset/MVP compatibility.
Room player registration and roster APIs keep their `api.players.*` facade contract;
admin, member, and public handler ownership is mapped in `admin-tournaments.md`.

## Import and file-size gates

`scripts/architecture-contract.test.ts` parses import, export, literal dynamic import,
and import-equals edges with the TypeScript parser, resolves local files through
`tsconfig.json`, and excludes stylesheet/asset imports from code edges. It resolves
local imports throughout handwritten `src/`; generated route targets are recognized
but excluded from the runtime graph. Admin domain cross-imports require an exact entry
in `admin-import-allowlist.json`, including edge kind and type-only status. New edges
and stale allowances fail. Feature-to-route, route-to-route, and shared-admin-to-domain
imports fail; type-only edges do not create runtime cycles.

`admin-file-size-baseline.json` freezes each current handwritten file at or above
800 lines with its responsibility and `UNFINISHED` status. Growth and stale records
fail; an unrecorded 1,000-line file fails. Current target overruns have an exact path,
target and maximum-line allowlist; new/stale warnings or growth beyond the recorded
maximum fail the architecture test. Existing debt remains visible until decomposition. Route, feature
module, and other source targets are 250, 500, and 700 lines. Generated route/API
files, tests, two generated static datasets and test support have exact exclusions;
`convex/schema.ts` remains separately reported as the canonical schema boundary.
`AdminSearch` styles live in its scoped CSS module, and the architecture test checks
that only the shell feature imports those classes.
Player Badges route aliases compose one feature; independent manual/auto-award
drafts and confirmation/reset rules are specified in admin-player-badges.md.
Merch workflow ownership and conditional state lifetimes are specified in
admin-merch.md. Editor state survives tab switches and product creation identity;
catalog/media/variant/ordering semantics remain separate from architecture movement.
Merch API facades retain registration/validators/auth; focused catalog/query/media/
settings/order-policy owners retain their existing bodies and compatibility exports.
All active Merch private APIs and proven historical settings APIs enforce merch;
public/member queries/submission keep their ownership policy. UNKNOWN uncalled
operations require ownership evidence before changing their permission contract.
Hermes Ops keeps its route as an auth/shell composition; refresh, period, and mutation
state stay in `HermesOpsPage`, while runtime health, controls, and metrics own their
read-only presentation. Hermes feature-control order and route/API separation have
source-level regression checks; runtime and Admin Bridge contracts stay covered by
the existing Hermes suites.
Profile backend helper/API compatibility and distinct verification admission rules
are specified in `profile-backend.md`; Hermes/invitation callers import plain internal
owners while the registered profile facade retains public API and helper exports.
Invitation selection/delivery/review ownership and scheduler compatibility are
specified in `community-invitation-backend.md`; private registration guards remain
at their original facades, separate from member/internal workflows.

## Tournament source of truth and snapshots

Profile owns current identity and MLBB preferences. Player owns the room registration
snapshot (nickname, main/secondary role, rank, Mythic stars). Tournament owns configuration
and lifecycle; tournamentParticipants owns entrant/generated-team identity and roster.
Team catalog supplies branded identity, snapshotted atomically as catalogIdentity, including
logoSrc. Stages/matches own competitive topology/results/locks.

Tournament assigned role is tournament scoped. Legacy `players.assignedRole` belongs to
room Split Team; it cannot represent multiple independent tournament assignments.
Generation stores `rosterRoleAssignments` as an optional snapshot on
`tournamentParticipants`, keyed by player ID and carrying the generated role and the
generator's fallback-input marker. `rosterPlayerIds` remains the canonical membership
list. Admin Team Review, the member room roster, and Profile read the same role snapshot.
Legacy rows without it remain readable and project the role as unavailable. Profile edits
do not rewrite generated roles; only an allowed explicit team regeneration creates a new
snapshot.

Competitive inputs are captured at registration and may refresh through explicit edits
while registration is open. Closing registration freezes those inputs for generation;
profile role/rank edits do not silently rebalance a tournament. Nickname display uses the
existing registration/participant snapshot unless an explicit identity repair refreshes it.
Cosmetic avatar projection may remain live if privacy safe. No profile sync mutation is needed.

Team party preference is allowed only for team tournaments with teamJoinEnabled. Individual
mode has neither party preference nor team identity. Preferences are best effort; independent
registration/eligibility, canonical uniqueness, team size and locks remain hard constraints.
Soft priority: core-role coverage → primary role → secondary role → Flex fallback → rank/star
balance → feasible party intent. Do not preserve preference by breaking role coverage.

Profile projection uses profiles.by_clerkUserId, players.by_clerkUserId/by_profileId,
tournaments.by_roomId and tournamentParticipants.by_tournamentId. Work scales with the
member's own registrations and tournaments, not full-table scans. Return whitelisted public
tournament/room labels and identifiers, a tournament-scoped own assignment role when
persisted, and safe team identity/readiness;
never teammate private IDs, contact fields, Clerk IDs or internal profile IDs.
Do not substitute room-scoped `players.assignedRole` for the tournament assignment.
When an older tournament team has no `rosterRoleAssignments` entry for the current
member, return a null role without inferring one from profile preferences.

Active participation excludes cancelled/invalid players and completed/archived tournaments.
Sort deterministically by ongoing, ready, registration_closed, registration_open and actual
participating draft, then stable ID. Draft CTA uses the room until public tournament visibility.
The Tournament Lifecycle header routes registration open/close through the tournament
transition mutation, which updates linked room registration and tournament lifecycle in
one transaction. Idempotent open/close repairs legacy mismatches; terminal states reject
reopening. Member registration and team generation enforce both lifecycle and room state.

## Release and destructive actions

Release only from clean canonical worktree/branch, correct Vercel project/team and
Supabase PROD plp-runtime (suvtgnqkjbafvaqcnpes). Do not deploy Convex for PLP.
Full release gate precedes deploy. Compatible backend
functions/schema land and are verified before frontend consumers. No mid-refactor production
deploy, blind rollback, global git add, speculative migration or deletion of UNKNOWN code.
Deletion needs import, dynamic, route/API, script/runtime, test/release, build, fallback and
asset proof; retain manual operational entrypoints if their use is unknown.

## Execution discipline

Coordinator owns all writes. Specialists are read-only and provide domain evidence.
Acceptance invariants precede changes; observations and hypotheses stay distinct. Context
packets list route → feature/state → API → auth → module/tables → consumers/tests.
Durable rules live here and in AGENTS.md; deployment IDs, logs and one-off IDs belong only
in dated audit evidence. Each domain checkpoint runs its harness, compares behavior/diff and
commits. After two failures inspect missing context/capability before retrying.
