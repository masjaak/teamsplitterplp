# Squad Clash / Admin redesign — progress

Baseline: `production/plp-canonical` @ `b232890`, prod `dpl_BgHsjsEUUrKqBPAK5NcLMjgj7zEt`, PROD runtime v9.
Nothing in this workstream is pushed, deployed, or migrated. Local commits only.

## Requirement traceability (2026-11-29, session 3)

Statuses: IMPLEMENTED LOCALLY = code + automated tests on this branch; nothing here is VERIFIED IN DEV/PRODUCTION.

| Requirement | Implementation | Test evidence | Environment | Status | Blocker |
|---|---|---|---|---|---|
| Reusable formats (RR/SE/DE/Group+Playoffs) | existing engine + `group_to_single`, crossover seating | format simulation, squad matrix tests | local | IMPLEMENTED LOCALLY | DEV deploy |
| Independent registration type | `registrationMode: "squad"` on any 5v5 format; individual unchanged | `tournamentSquads.integration.test.ts` (4 formats) | local | IMPLEMENTED LOCALLY | DEV deploy |
| Squad Clash preset | preset fills standard fields (5v5, 8, group_to_single, BO1/3/5, squad mode, 2 subs) | TournamentNewPage tests | local | IMPLEMENTED LOCALLY | browser check needs DEV admin |
| Custom tournament creation | existing wizard + new fields | existing wizard tests | local | IMPLEMENTED LOCALLY | — |
| Format editing (playoff BO) | `saveFormat.playoffBestOf`; existing lock after finished match / active stage | squad test "Format tab" | local | IMPLEMENTED LOCALLY | — |
| Squad registration | `tournamentSquads` + state machine | rules + integration tests; synthetic harness screenshots | local | IMPLEMENTED LOCALLY | DEV deploy |
| Squad logo | R2 signed upload → participant `avatarUrl` | champion avatar asserted in tests | local | IMPLEMENTED LOCALLY | — |
| Roster configuration | `squadMaxSubstitutes` 0–5; active players = 5 (5v5 game mode) | "honours a configured substitute limit" | local | IMPLEMENTED LOCALLY | — |
| Admin approval | capacity-checked, reason on reject, audit | integration + panel tests, harness screenshot | local | IMPLEMENTED LOCALLY | — |
| DEV runtime deployment | bundle builds | `supabase functions deploy` → 403 (CLI logged in as an account without access to pakloginpak-dev) | — | BLOCKED | owner: log CLI in with the PLP Supabase account |
| Authenticated tournament E2E | — | — | — | BLOCKED | DEV deploy + DEV member/admin accounts |
| Admin redesign | V01.1 tokens, sidebar, selected nav, focus | route smoke, visual 0.000% (public) | local | IN PROGRESS (shell only; per-route content not rebuilt) | — |
| Landing image Worker fix | worker resolves published assets after cutoff, fallback to verified objects | `worker.test.ts` (6 cases); DEV query shape checked read-only | local | IMPLEMENTED LOCALLY | worker deploy needs `RUNTIME_URL` + `RUNTIME_PUBLISHABLE_KEY` vars and release authorization |
| Member App image sync | already synced (upcoming events, room media, merch, squad logos) | code audit | — | NO CHANGE NEEDED | — |
| Admin optimization | squad panel replaces individual roster tools on squad events | — | local | IN PROGRESS | usage data |
| Final regression | — | 4742/4742 x2, typecheck, build, smoke 52/52, public visual 0.000% | local | PASS (local) | one earlier unreproduced test failure (unidentified, 0/4 reruns) |
| Release readiness | — | — | — | NOT READY | DEV verification, authorization |

### Format × registration compatibility (code-tested)

| Format | Individual | Squad |
|---|---|---|
| Round Robin | existing tests | tested (stage completes) |
| Single Elimination | existing tests | tested (champion with logo) |
| Double Elimination | existing tests | tested (champion with logo) |
| Group Stage + Playoffs | format simulation (8 entrants) | tested (full Squad Clash) |

Squad mode stays 5v5-only: 1vs1 has no squad. Approval is manual only (no auto-approve option).

### Landing worker rollout
1. Deploy worker code with no new vars → identical behaviour (lookups skipped).
2. Set `RUNTIME_URL` (prod runtime) and `RUNTIME_PUBLISHABLE_KEY` (public key) → still identical until an admin publishes after 2026-11-30T00:00Z.
3. Rollback: redeploy previous worker or remove `RUNTIME_URL`.

### Admin design-to-route coverage
Design frames (V01.1): 132 inherited + 61 tournament/system frames; they are states/variants of ~26 existing routes, not 193 pages. Implemented: shared shell tokens, sidebar, selected state, focus. Not implemented: per-route content (overview "Perlu perhatian" table, flat stat figures, top-bar breadcrumb, tables/drawers per route).

## Squad registration design (squad_v1)

- `createEvent({ registrationMode: "squad" })` (5v5 only) → `registrationPolicy: "squad_v1"`, `squadCapacity = capacity`, `squadRules = {activePlayers: 5, maxSubstitutes: 2}` (stored per tournament, so configurable).
- Table `tournamentSquads` (tournament-scoped; no global clan system). Runtime stores Convex tables in the generic `plp_runtime.documents` store, so **no Supabase migration** is needed.
- State machine (`convex/tournament_squad_rules.ts`, tested): `pending → approved | rejected | withdrawn`; captain edit or a listed player's dispute sends an approved squad back to `pending`; `rejected → pending` on resubmit; `withdrawn` is terminal. "Draft" is the unsent form; "Locked" is derived: edits only while the tournament is `registration_open`, review only while `registration_open`/`registration_closed`.
- Server rules: verified + active members only (existing `isEligibleMemberProfile`), exactly 5 players, ≤2 substitutes, no duplicates, one live squad per player per tournament, one live squad per captain, case-insensitive unique name (2–32 chars, letters/digits/space/`.'&_-`), logo PNG/JPG/WebP ≤1 MB checked from storage metadata, consent checkbox required.
- Consent model: captain-managed; captain confirms consent. A listed player can press "Saya tidak ikut squad ini" → squad returns to review with a dispute count the admin sees.
- Approval: admin only (`tournament_management`), capacity counted inside the serializable mutation, re-checks eligibility/conflicts, creates the `tournamentParticipants` row (sourceType `team`, displayName = squad name, avatarUrl = logo URL). Reject needs a reason. Removing an approved squad is blocked once any fixture exists. Every review writes an audit row.
- Individual, party and anonymous room-form entry are rejected on squad events. Room-player team readiness is skipped for squad_v1 (rosters are validated at approval).

## Media inventory (code audit)

| Surface | Placement | Data source | Admin control | Synced? |
|---|---|---|---|---|
| Landing `/` | hero, community, tournament, mabar moment, app preview, 2 upcoming-event images | `cloudflare/workers/plp-public-landing-assets` — **hardcoded** slot → R2 object map | Admin → Landing Assets (slots with ratio/helper text) | **No.** Admin uploads do not reach the public page; replacing needs a worker code change + deploy |
| Landing `/about` | community, mabar, app preview | same worker | same | No (same gap) |
| Landing gallery | photo stories | public landing snapshot | — | content currently empty |
| Landing OG | static `og-pakloginpak-hero-v3.jpg` | static brand asset | none (by design) | n/a |
| Member Home | upcoming event slides | `landingAssets.listUpcomingEventPublic` | Admin → Landing Assets → Upcoming Event (active, order) | Yes |
| Member room | room OG + winner photos | room `ogImageStorageId` etc. | Admin room media fields | Yes |
| Member merch | merch images | merch records | Admin → Merch media | Yes |
| Tournament surfaces | squad logos | squad `logoStorageId` → participant `avatarUrl` | captain upload, admin review | Yes (new) |

Recommended fix for the landing gap (not done — production infra): the worker resolves the slot through the published `landingAssets` record and keeps today's verified object as fallback; cache-bust by asset `updatedAt`. Needs a worker deploy and owner sign-off because it can change live landing images.

## Optimization decisions (evidence so far)

| Feature | Decision | Reason |
|---|---|---|
| Landing Assets admin (7 slots) | IMPROVE (blocked) | Edits don't reach the public landing (see above); label it or fix the worker |
| Participants tab on squad events | MERGE | Squad review replaces the individual roster tooling for squad_v1 only |
| Legacy room tools `/admin/tournaments/legacy*` | KEEP (hidden) | Compatibility routes with audited guards |
| Other menus | BLOCKED | No usage data gathered; nothing hidden or removed |

## Owner actions needed
1. `! npx supabase login` (or provide `SUPABASE_ACCESS_TOKEN`) so the runtime can be deployed to DEV.
2. Two or more DEV member test accounts (Clerk bot protection) for the member-side E2E.
3. Decide on the landing-worker media fix (changes live images).
