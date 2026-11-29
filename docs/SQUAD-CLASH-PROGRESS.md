# Squad Clash / Admin redesign — progress

Baseline: `production/plp-canonical` @ `b232890`, prod `dpl_BgHsjsEUUrKqBPAK5NcLMjgj7zEt`, PROD runtime v9.
Nothing in this workstream is pushed, deployed, or migrated. Local commits only.

## Workstream matrix (2026-11-29, session 2)

| Workstream | Status | Evidence |
|---|---|---|
| Group Stage + Playoffs | DONE locally | `bf4a502` (was `b72ace2` before amend); format simulation test |
| Stage-specific format editing | DONE locally | `8e9186a`; `saveFormat.playoffBestOf`, guard blocks edits after a finished match / active stage |
| Squad registration (backend) | DONE locally | `0629523`; `tournamentSquads.integration.test.ts` |
| Squad registration (member UI) | DONE locally, not browser-verified | `4c83c84`; `SquadRegistrationCard.lifecycle.test.tsx` |
| Squad logo integration | DONE locally | R2 via existing signed upload; approved squad logo → participant `avatarUrl` → existing standings/bracket/champion projections |
| Admin squad management | DONE locally, not browser-verified | `3fd8117`; `TournamentSquadReviewPanel.lifecycle.test.tsx` |
| DEV runtime integration | BLOCKED | `supabase functions deploy` → `AccessTokenRequiredError` (no CLI login on this machine). Bundle builds (206 modules). Nothing changed on DEV |
| Authenticated tournament E2E (DEV) | BLOCKED | Needs the DEV runtime deploy above, plus DEV member identities (Clerk bot protection blocked programmatic sign-up previously) |
| Admin Dashboard redesign | PARTIAL | `ffa63d0`: V01.1 tokens scoped to `.plp-admin`, 240px sidebar, selected nav, focus ring. Route-by-route rebuild of 193 frames NOT done |
| Landing & Member media sync | AUDITED, gap documented, not fixed | see "Media inventory" |
| Admin optimization | AUDITED (partial), no UI removed | see "Optimization decisions" |
| Final regression | PARTIAL | 4732/4732 tests (one earlier run had 1 failure that did not reproduce on two reruns), typecheck, build, route smoke 52/52, public visual 0.000% desktop/mobile |
| Release preparation | NOT READY | runtime must be deployed DEV→PROD before frontend; owner release authorization |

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
