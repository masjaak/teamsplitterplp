# HANDOFF_CURRENT.md

Project context entrypoint for `teamsplitterplp` (Pak Login Pak Team Splitter).

Read this file before starting any new task. Update the **Recent changes** section after every meaningful change.

---

## What this app does

Public-form mabar (Mobile Legends 5v5) team splitter + match-bracket tracker.

- **Public homepage** lists all mabar rooms with status pills (Open / Penuh / Berjalan / Tutup / Arsip) and per-status CTAs (Masuk Room / Lihat Roster / Lihat Hasil). Default tab on the homepage is **Open**; users can switch to Selesai / Arsip / Semua.
- **Public room route** (`/room/$roomCode`) shows status, registration form when Open, submitted-state confirmation card with team + final role after Split Team has run, Jadwal Match (collapsed accordion), and Daftar Player grouped by team.
- **Admin route** (`/admin`) uses Admin username/password sessions. Admin creates rooms, edits/invalidates/deletes players, runs **Split Team** + **Acak Ulang** + **Reset Teams**, generates brackets, records match results.

## Stack

- React + TypeScript + TanStack Router (file-based routes in `src/routes/`)
- TailwindCSS for styling, custom `soft-card` / `soft-card-flat` utilities in `src/styles.css`
- Legacy backend: Convex (`mellow-ermine-742`), currently unavailable on its free-plan limit; selected Supabase DEV slices are staged, with no production cutover. Schema remains in `convex/schema.ts`.
- Vitest for testing — **4,457 tests** at this migration checkpoint
- Vite build, prerendered single page

## Engineering rules — agent_rule.txt

- TDD mandatory: red → green → refactor for every change
- State machines mandatory: explicit states, events, transitions, guards, side effects
- Reject invalid transitions explicitly and test them
- Pure transitions where possible; isolate side effects in services
- Existing tests must stay green; regression test for every bug fix

## Source-of-truth state machines (with tests)

| Concern                                                                   | Module                                                                             | Tests                                           |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------- |
| Branded team pool + random N selection                                    | `src/lib/branded-teams.ts`                                                         | `branded-teams.test.ts` (15)                    |
| 5v5 splitter contract                                                     | `src/lib/team-splitter.ts`                                                         | `team-splitter.test.ts` (9)                     |
| Re-Split: clear-before-assign                                             | `src/lib/regenerate-assignments.ts`                                                | `regenerate-assignments.test.ts` (6)            |
| Reset Teams: clear players + bracket                                      | `src/lib/reset-teams.ts`                                                           | `reset-teams.test.ts` (5)                       |
| Active-roster 5-player clamp                                              | `src/lib/roster-clamp.ts`                                                          | `roster-clamp.test.ts` (9)                      |
| Single-open accordion                                                     | `src/lib/single-accordion.ts`                                                      | `single-accordion.test.ts` (6)                  |
| Player display hierarchy                                                  | `src/lib/player-display.ts`                                                        | `player-display.test.ts` (16)                   |
| Submitted confirmation states                                             | `src/lib/personal-confirmation.ts`                                                 | `personal-confirmation.test.ts` (11)            |
| Homepage status pill + CTA                                                | `src/lib/room-card-status.ts`                                                      | `room-card-status.test.ts` (8)                  |
| Homepage filter tabs                                                      | `src/lib/room-filter.ts`                                                           | `room-filter.test.ts` (9)                       |
| Share My Team text builder                                                | `src/lib/share-team.ts`                                                            | `share-team.test.ts` (10)                       |
| Copy Team Lineup text builder                                             | `src/lib/share-team-lineup.ts`                                                     | `share-team-lineup.test.ts` (12)                |
| Player operational status (Batal / No-show / promote)                     | `src/lib/player-status.ts`                                                         | `player-status.test.ts` (14)                    |
| Restore-overflow + Promote-overflow guard (server-side)                   | `convex/active_team_guard.ts`                                                      | `convex/active_team_guard.test.ts` (18)         |
| Viewer timezone detection (browser → WIB/WITA/WIT)                        | `src/lib/viewer-tz.ts`                                                             | `viewer-tz.test.ts` (10)                        |
| Time-only schedule formatter (HH.MM TZ)                                   | `convex/roomTime.ts` (`formatTimeInTz`)                                            | `roomTime-format-time.test.ts` (8)              |
| Room health check (pre-mabar admin sanity)                                | `src/lib/room-health-check.ts`                                                     | `room-health-check.test.ts` (15)                |
| Admin session label (localStorage, NOT auth)                              | `src/lib/admin-session.ts`                                                         | `admin-session.test.ts` (11)                    |
| Audit log line formatter (time · actor · action · target)                 | `src/lib/audit-log-format.ts`                                                      | `audit-log-format.test.ts` (6)                  |
| Full MLBB rank ladder + safe `rankWeight` for legacy values               | `src/lib/players.ts` (`RANKS`, `rankWeight`)                                       | `rank-ladder.test.ts` (9)                       |
| Optional player Mood ("Mood malam ini") + server validator                | `convex/mood.ts` (re-exported via `src/lib/mood.ts`)                               | `mood.test.ts` (8)                              |
| In-joke special player flavor (Pablo Honey, El Jumawa)                    | `src/lib/special-player-flavor.ts`                                                 | `special-player-flavor.test.ts` (14)            |
| Typed-confirmation gate for destructive room delete                       | `src/lib/room-delete-confirm.ts`                                                   | `room-delete-confirm.test.ts` (9)               |
| Bracket node view derivation (List + Bracket views)                       | `src/lib/bracket-node-view.ts`                                                     | `bracket-node-view.test.ts` (10)                |
| Bracket public display gate (hidden / draft / active / finished)          | `src/lib/bracket-public-display.ts`                                                | `bracket-public-display.test.ts` (9)            |
| Manual team pool persistence (per-room localStorage)                      | `src/lib/manual-pool-store.ts`                                                     | `manual-pool-store.test.ts` (17)                |
| Team name validator (length / control-char / type — shared client+server) | `src/lib/team-name-validation.ts`                                                  | `team-name-validation.test.ts` (14)             |
| Tournament Builder mutation guards (assignTeamToSlot, startTournament)    | `convex/tournament_builder_guards.ts`                                              | `convex/tournament_builder_guards.test.ts` (20) |
| Empty bracket-slot label (TBD / Pemenang Match N / Menunggu pemenang)     | `src/lib/bracket-slot-label.ts`                                                    | `bracket-slot-label.test.ts` (6)                |
| Dummy team names generator (admin "Isi Dummy Team" preview)               | `src/lib/dummy-team-names.ts`                                                      | `dummy-team-names.test.ts` (9)                  |
| Team registration quota (max 4 squads per room — shared client+server)    | `src/lib/team-registration-quota.ts`                                               | `team-registration-quota.test.ts` (10)          |
| Cover-fit canvas geometry (OG image compressor target frame)              | `src/lib/cover-fit.ts`                                                             | `cover-fit.test.ts` (9)                         |
| Rebuild SplitResult from persisted player rows (refresh-safe)             | `src/lib/derive-split-result.ts`                                                   | `derive-split-result.test.ts` (10)              |
| Pair bracket matches by `nextMatchId` for connector rendering             | `src/lib/bracket-pairs.ts`                                                         | `bracket-pairs.test.ts` (9)                     |
| Single-elimination bracket builder (full tree, play-in + byes)            | `convex/single_elim_builder.ts` (re-exported via `src/lib/single-elim-builder.ts`) | `single-elim-builder.test.ts` (10)              |
| Detect legacy / casual single-round bracket data                          | `src/lib/legacy-bracket.ts`                                                        | `legacy-bracket.test.ts` (5)                    |
| Substitute Pemain validator (Ganti Pemain admin flow)                     | `convex/substitute_guard.ts`                                                       | `convex/substitute_guard.test.ts` (12)          |
| Move Player validator (Pindah Team admin flow)                            | `convex/move_player_guard.ts`                                                      | `convex/move_player_guard.test.ts` (9)          |
| Swap Match Team validator (admin pre-match correction)                    | `convex/swap_match_team_guard.ts`                                                  | `convex/swap_match_team_guard.test.ts` (11)     |
| MVP candidate filter                                                      | `src/lib/mvp-candidates.ts`                                                        | `mvp-candidates.test.ts` (8)                    |
| Player Card result derivation                                             | `src/lib/player-match-result.ts`                                                   | `player-match-result.test.ts` (15)              |
| Copy Match Schedule text builder                                          | `src/lib/share-match-schedule.ts`                                                  | `share-match-schedule.test.ts` (10)             |
| Player card quote bank + role-pooled selector                             | `src/lib/share-quote-bank.ts`                                                      | `share-quote-bank.test.ts` (15)                 |
| Download share-card filename                                              | `src/lib/share-card-filename.ts`                                                   | `share-card-filename.test.ts` (11)              |

## Hard invariants (do not break)

- **5v5**: `splitTeams()` always produces teams of exactly 5 slots; `regenerateTeamAssignments` clears stale `teamName` before writing new ones; `clampActiveRoster` is the rendering safety net. **Server-side** capacity guards now also block restore (`updatePlayer`) and promote (`promotePlayerToTeam`) Convex mutations from creating a 6-active-player team — see `convex/active_team_guard.ts`.
- **Splitter ONLY runs on explicit admin click** (`Split Team` / `Acak Ulang`). After persistence, `players.team_name` + `players.assigned_role` are the source of truth. On admin-page refresh / room switch, the local "Hasil Split Team" view is **rebuilt** from those persisted fields via `deriveSplitResultFromPlayers` (no randomization). Reset Teams clears the persisted fields explicitly. The public room route reads `team_name` directly — never calls the splitter.
- **Reset Teams clears bracket**: `resetTeamsForRoom` calls both `clearTeamAssignmentsForRoom` AND `resetBracket`. A previous regression had only the first running, so old bracket names persisted forever.
- **Random branded selection on every Split / Reshuffle**: `pickRandomBrandedTeams(N)`. Never `BRANDED_TEAMS.slice(0, N)`.
- **Nickname-primary**: `getDisplayName` returns nickname first; `getDisplayRole` returns assigned > main > secondary; never `Main / Secondary` after split.
- **Logos only at team-level**: collapsed match row, expanded roster team header (when shown), Daftar Player team accordion header, admin team-result card. Never on player rows.
- **No "5 player vs 5 player"** on collapsed match cards. Always 5v5 implicit.
- **Submission lock** is per-room: `plp-submitted-room-<code>-<roomId>`. Convex `submitPlayerToRoom` enforces room-scoped nickname dedupe (case + whitespace normalized).
- **Edge OG middleware** at `middleware.ts` (repo root) injects room-specific `<title>` / `og:title` / `og:description` / `og:url` / `twitter:title` / `twitter:description` for `/room/:roomCode` requests. Verified in production via `curl -s -A "WhatsApp/2.0" "https://teamsplitterplp.vercel.app/room/<code>" | grep -oE '<title>[^<]*</title>\|og:(title\|description\|url)" content="[^"]*"'` — returns room-specific copy. Requires server-side env var `CONVEX_URL` on Vercel (NOT `VITE_CONVEX_URL`, which only exists in the browser bundle). Failure mode: returns the unmodified shell. **Diagnostic headers** on every middleware response: `x-plp-og: room | fallback` and (on fallback) `x-plp-og-reason: missing-env | room-not-found | convex-error` — visible via `curl -i`. **og:image stays global** (`/og-image.png`) by Phase 1 design; per-room OG image generation is out of scope for v1. **WhatsApp / Discord cache** the preview for ~7 days; if a stale preview persists after a deploy, append `?v=2` (or any new query param) to the room URL once when sharing — the middleware ignores query strings and still emits the canonical `og:url` without the buster.
- **Vercel build command** is `npm run build` (plain Vite). Convex backend is deployed MANUALLY via `npx convex deploy --yes` from a developer terminal — never via Vercel build hook. Why: the previous `npx convex deploy --cmd 'npm run build'` build command required `CONVEX_DEPLOY_KEY` env var on Vercel; if that key was missing/expired, every Vercel build silently failed and the old deploy kept serving stale code. Trade-off: schema/mutation changes must be pushed to Convex MANUALLY before pushing the matching client code to git. If you forget, the frontend will call mutations that don't exist on Convex and 404. Workflow: `npx convex deploy --yes` → `git push` → Vercel auto-rebuilds the frontend.
- **Use `<SoftSelect>` for every admin dropdown.** Native `<select>` cannot fully style its OPENED menu (Safari / Firefox / Chrome each draw their own OS picker), which breaks the soft-card visual language. The shared component lives at `src/components/ui/soft-select.tsx` — Radix-Select-backed, fully-styled trigger AND popover content. Compact `size="sm"` variant is the canonical inline picker for admin player rows. `tone="destructive"` for excluded statuses. Radix Select disallows `value=""` items — use a sentinel like `"__clear__"` or pass `value={undefined}` for placeholder state. The earlier `AppSelect` (native-select-with-styled-trigger) was a partial fix and has been removed.

## Convex schema fields that matter

- `players.teamName?: string` — set by Split Team, cleared by Reset Teams
- `players.assignedRole?: string` — final role chosen by the splitter
- `bracketMatches.teamAName / teamBName / winnerTeamName / etc.` — written when bracket is generated, cleared by Reset Teams via `resetBracket`

## Recent changes (newest first — keep ≤ 10 entries)

- **`(8e9e6f7)` — Preserve Supabase landing data through the Home fallback (21 Nov 2026 WIB).** Lifted the staged public-review query beside the landing-stats query and pass both verified datasets to the existing error-boundary fallback. A clean local browser run rendered 995 members, 89 cities, 2 active rooms, and 72 public reviews when the Convex community-settings query failed. The remainder of Home still depends on Convex, and the local production Clerk key rejects localhost. Targeted tests/ESLint, full Vitest 4,457/4,457, typecheck, staging build, and 49/49 offline route smoke passed. No Vercel or production deployment; gates remain 4/11.

- **`(841f67e)` — DEV Supabase public landing aggregates (21 Nov 2026 WIB).** Added a typed, ID-mapped projection for 18 `distributionSnapshots` rows, a public-safe stats RPC and Realtime stream, and the `LandingPage` path behind `VITE_PLP_SUPABASE_LANDING_STATS` (off). The rollback SQL contract verifies payload parity, IDs, RLS/grants, aggregation, source triggers and cleanup; anonymous REST returned 995 members, 89 cities, 2 active rooms and the real Realtime smoke received an update with its timestamp restored. Full Vitest 4,457/4,457, typecheck, staging build, 49/49 offline route smoke, targeted TypeScript/UI and Realtime-smoke ESLint, env-safety, and public-artifact checks passed. Local browser rendered those stats after the existing Convex settings query failed; the rest of Home still depends on Convex. No preview or production deployment; gates remain 4/11.

- **`(91e619e)` — DEV Supabase signed-user seen write (20 Nov 2026).** Added the JWT-owned, idempotent signed-user RPC and DEV-only adapter for `SignedInWithProfileGate` behind `VITE_PLP_SUPABASE_SIGNED_USER_SEEN` (off). DEV source parity covers all 995 rows; the rollback contract verifies grants, owner derivation, profile/review readback, and spoofed-ID rejection, leaving the snapshot unchanged and control disabled. Full Vitest 4,452/4,452, typecheck, build, 49/49 isolated route smoke, targeted ESLint, env-safety, and public-artifact checks passed. Hosted Clerk TPA and a real authenticated JWT remain unverified. Admin analytics, backup/export, and other signed-user readers still use Convex; gates remain 4/11 and production is unchanged.

- **`(0c2e4e0)` — DEV Supabase profile update submission and review (20 Nov 2026).** Added a typed/backfilled `profile_update_requests` table for all 473 snapshot requests, owner-JWT update and pending-state RPCs, owner/admin Realtime signals, and a `member_review` capability-checked approve/reject RPC. Profile and onboarding pages plus `/admin/member-verification?section=updates` use Supabase only behind `VITE_PLP_SUPABASE_PROFILE_UPDATES` (off); `plp-admin` is active in DEV at version 9. SQL rollback contracts cover source parity, validation, owner isolation, pending replacement, admin permissions, approve/reject, audits, and notification resolution; zero test rows remain and `profile_update_enabled` is false. Full Vitest 4,448/4,448, typecheck, build, 49/49 offline route smoke, ESLint, env-safety, and public-artifact checks passed. Real Clerk TPA/JWT and Edge HTTP with a live admin session remain unverified. Other member-review workflows still use Convex; gates remain 4/11 and production is unchanged.

- **`(292dbab)` — DEV Supabase member-claim admin review (20 Nov 2026).** Added the private capability-checked claim-list/approve/reject transaction, DEV Edge Function routing, and a Supabase-only Database Member admin path behind `VITE_PLP_SUPABASE_MEMBER_DATABASE` (off). The DEV SQL rollback contract and component/handler tests passed; `plp-admin` is active at DEV version 8. Full Vitest 4,435/4,435, typecheck, production build, 49/49 offline route smoke, changed-file ESLint, env-safety, and public-artifact checks passed. No real admin session invoked the Edge Function; Clerk TPA and signed email/username claims remain unverified. Other member-database tools and the rest of the application still use Convex. Gates remain 4/11; production and feature flags are unchanged.

- **`(207b507)` — DEV first-time profile-create RPC (20 Nov 2026).** Added a `CompleteProfilePage` create-only opt-in to `public.plp_create_member_profile_v1`; the JWT subject owns the write, the public wrapper is `SECURITY INVOKER`, and the private fixed-search-path definer performs the transaction. It validates onboarding/eligibility, serializes owner and nickname checks, writes the typed profile/self projection, verification audit, per-reviewer notification rows, and a suppressed Hermes job. The SQL contract passed with synthetic JWT claims inside a rollback; data counts remained unchanged. The runtime control and both UI flags are off because the pinned adminAccess snapshot has zero Clerk subject mappings. Real TPA/session, dashboard notification readback, and registration completion are NOT VERIFIED. Full Vitest 4,425/4,425, typecheck, build, and 49/49 route smoke pass; gates remain 4/11 and production is untouched.

- **`(dc87b31)` — Staged Supabase member-profile reads across the app (20 Nov 2026).** All eight `profiles.getMyProfile` callers now share one DEV-only Clerk-token adapter; the root gate also subscribes to the owner row through Supabase Realtime and invalidates the common query. Migrations `20261120072626` and `20261120073211` expanded the owner-only projection, verified all 873 snapshot rows, and added the table to `supabase_realtime`. Tests cover backend selection, strict data shape, owner RLS/grants, and subscription auth/filter/cleanup. Full Vitest: 4,420/4,420; typecheck, build, 49/49 route smoke, env-safety, and public-artifact checks passed. Real Clerk TPA/JWT and authenticated Realtime remain unverified. Profile writes and `signedUsers.upsertCurrentUserSeen` still use Convex. Feature flag off; gates remain 4/11; no deployment or production changes.

- **`(b9ab1c5)` — Staging Supabase member shell-gate read (20 Nov 2026).** Added DEV projection fields for profile admission and connected `SignedInWithProfileGate` behind `VITE_PLP_SUPABASE_MEMBER_SELF=true`; it uses a Clerk session token, keeps ownership in RLS, and sends errors to the route boundary instead of redirecting to onboarding. DEV source parity and synthetic owner-RLS/grant checks passed (873 rows). Full Vitest: 4,414/4,414; typecheck, build, and 49/49 offline route smoke passed. Real Clerk TPA/session acceptance is not verified. The flag is off; child profile reads/writes and `signedUsers.upsertCurrentUserSeen` still use Convex. Gates remain 4/11; no production changes.

- **`(920055e)` — Staged public tournament-detail read + Realtime (20 Nov 2026).** Added the DEV-only `plp_public_tournament_detail_v1` projection from the private typed tournament tables, with trigger refresh, public read-only RLS, and a filtered Realtime stream. The `/tournament/$tournamentId` and player routes can use it behind `VITE_PLP_SUPABASE_PUBLIC_TOURNAMENT_DETAIL`; the flag is not enabled in the deployed preview or production. Historical variant fields needed by the detail projection were restored from the private compatibility snapshot. Full Vitest: 4,413/4,413; typecheck, build, 49/49 route smoke, 9/9 Data API safety probes, rollback SQL contract, live DEV adapter read and live Realtime event passed. The live read returned 2 tournament details, 3 stages, 64 participants and 63 matches. The public `/turnamen` list also rendered 8 Supabase DEV cards at 1440px and 390px without overflow. An authenticated browser detail test remains blocked by the real Clerk session/profile gate; no test member credentials are present. Gates remain 4/11 and no production cutover occurred.

- **`(060f3c6)` — DEV portal Realtime + safer source delta checks (20 Nov 2026).** Added a public-safe status stream and private-settings trigger. The rollback SQL contract passed and an anonymous Realtime WebSocket received the real status projection update; only `portalUpdatedAt` changed during the smoke and its original value was restored. A DEV-only admin adapter is gated off pending a real login/session verification. The delta comparator now checks each baseline collection against its pinned manifest count; 9/9 comparator tests pass. Validation: 4,405 Vitest tests, typecheck, build, 49/49 isolated route smoke, 8/8 Supabase Data API probes, 3/3 collection parity tests, and a live read-only DEV Data API preflight passed. Protected preview `dpl_GYAFnb7an1aU7c2CMTVRzuppU4a5` is READY, SSO-protected, and has zero aliases; its local prebuilt artifact was built from clean `ecc67a6`. Browser access remains unverified because no protection bypass/share link was created. The anonymous `/room/c4g5jm` UI smoke cannot render while ambient settings and badge queries still require Convex; both `mellow-ermine-742` and `hardy-panther-832` log the free-plan-disabled error. The R2 media proxy also needs a DEV-bucket-scoped read token stored as a Supabase function secret; the local Wrangler CLI is unauthenticated. The owner is restoring Convex. Gates remain 4/11; no production cutover or database changes.



## Roadmap state

- ✅ **Phase 1** — Clerk auth + Staging
- ✅ **Phase 2** — Profile system + Mobile shell + PWA + Home/Sosmed/Champion + Community Settings
- ✅ **Phase 3** — Tournament Availability / RSVP
- ✅ **Phase 4a** — Add to Calendar (URL + ICS)
- 🟡 **Phase 4b** — Google Calendar OAuth auto-sync (ON HOLD)
  - **Why hold**: needs (1) Google Cloud Console setup from user (~1-2 hrs prep), (2) Convex+Clerk JWT integration for secure backend access to OAuth tokens. Phase 4a covers 95% of community value cross-platform.
  - **Resume trigger**: when admin needs to broadcast time changes and wants Google Calendar entries to auto-update for opted-in members. Or when Convex+Clerk JWT is set up for production rollout.
  - **Estimated work**: 1-2 hrs user prep (Cloud Console + OAuth Client) + 4-6 hrs implementation (token storage, sync engine, opt-in flow, fan-out cron)
- ⬜ **Phase 5** — Push Notifications (OneSignal — needs user OneSignal account)
- ⬜ **Phase 6** — Dashboard widgets integration (internal-only)
- ⬜ **Phase 7** — Roster lock extend
- ⬜ **Phase 8** — Match attendance (needs Phase 5)
- ⬜ **Phase 9** — Achievement badges improvement
- ⬜ **Phase 10** — DB expansion (partial — profiles done; teams, attendance, calendarEvents queued)

## Definition of Done for any task

- agent_rule.txt followed (TDD red→green, state machine documented)
- Tests added first; existing tests stay green
- `npm run typecheck` clean
- `npm run build` green
- Convex schema only changed additively (existing rows still validate)
- No data migration without explicit user approval
- Update **Recent changes** in this file
- Do NOT push (`git push`) without explicit user approval
