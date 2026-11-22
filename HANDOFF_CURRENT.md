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
- Vitest for testing — **4,521 tests** collected; latest full result is recorded under Recent changes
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

- **`(6715d7f)` — DEV Supabase merch request and admin-control slice (22 Nov 2026 WIB).** Added typed request/item/event storage, JWT-owned checkout preview/submit, idempotency, profile/contact/quantity guards, owner-scoped receipt readback, and `plp-admin` readiness/open/close operations guarded by the `merch` capability. Admin mode changes write audit records and update a server-only runtime switch. `catalog_authority_transferred` defaults false and blocks effective open/preview/submit until an owner-controlled catalog-authority transfer; Convex merch editing remains active, so the flags stay off. Receipt query caching now includes the Clerk user ID. Corrected a privacy-test false positive caused by scanning numeric timestamps. Full Vitest 4,521/4,521 across 444 files, both typechecks, production build, 49/49 isolated route smoke, env-safety, public-artifact, `git diff --check`, and changed-file ESLint with the repository’s Prettier rule excluded passed. SQL and the transaction/concurrency fixture were not executed against PostgreSQL. Supabase plugin is available but not installed; Supabase CLI, `psql`, Docker, and access credentials are absent. Current Clerk CLI is unauthenticated; its prior authenticated profile did not expose the PLP app. R2 credentials are absent. No hosted migrations, gate writes, push, or deployment. Latest locally recorded readiness is 4/11; live DEV/PROD registries are **NOT VERIFIED**.

- **(uncommitted) — Read-only live-gate query prepared (22 Nov 2026 WIB).** `scripts/migrations/read_plp_cutover_gates.sql` reads gate rows and counts without modifying them; execute separately against DEV and PROD after Supabase access is connected. It has not run; no live registry status is inferred.

- **`(fb93ca4)` — DEV public managed merch catalog read (22 Nov 2026 WIB).** Added typed, source-preserving projections for `merchProducts` (1), `merchProductImages` (9), `merchProductVariants` (0), and `merchSettings` (1), plus a public-safe catalog RPC and DEV R2 media aliases restricted to visible, non-archived products. Listing, product detail, featured, and landing-showcase reads can select Supabase behind `VITE_PLP_SUPABASE_PUBLIC_MERCH` (off); static fallback remains unchanged. Merch admin writes, source-mode changes, variants/orders, and checkout still use Convex, so the staged projection is not a live replacement and must not be enabled against changing source data. Full Vitest 4,509/4,509, typecheck, migration typecheck, production build, 49/49 offline route smoke, env-safety, public-artifact, and changed-file ESLint rules (excluding Prettier formatting findings) passed. SQL and R2 alias checks were not run against DEV: Supabase CLI/access, PostgreSQL, and Docker are unavailable. No hosted writes or deployment; readiness remains 4/11.

- **`(73d9b37)` — DEV public review vertical slice (22 Nov 2026 WIB).** Added the Supabase DEV submit RPC with Clerk-JWT-derived ownership, source-payload preservation, capability-checked admin list/count/moderation operations, live sanitized projection, and Realtime invalidation for the public landing and moderation UI. The profile/admin adapters are gated by `VITE_PLP_SUPABASE_PUBLIC_REVIEWS` (off); Convex fallback remains. Full Vitest 4,503/4,503, typecheck, migration typecheck, production build, 49/49 offline route smoke, env-safety, public-artifact, and changed-file ESLint rules (excluding the repository’s legacy Prettier formatting violations) passed. The migration/test/rollback SQL was not executed: Supabase CLI, local PostgreSQL, and Supabase MCP access are unavailable; hosted Clerk TPA and real JWT verification remain untested. No hosted writes or deployment; readiness stays 4/11.

- **`(304eb03)` — DEV Supabase public distribution on landing (22 Nov 2026 WIB).** The homepage can use the existing `plp-public-distribution` Edge read behind `VITE_PLP_SUPABASE_PUBLIC_DISTRIBUTION_MAP` (off), skips its Convex active-snapshot/member-distribution reads, and renders a bounded aggregate preview with the existing Realtime invalidation channel. No names or member rows enter the preview. Full Vitest 4,489/4,489, typechecks, build, 49/49 offline route smoke, env safety, and public artifact passed. The flag is off and the Supabase Edge/SQL path was not runtime-tested or deployed; gates remain 4/11 and production is unchanged.

- **`(652b5e4)` — DEV Supabase admin analytics read (22 Nov 2026 WIB).** Added an admin-token RPC that checks the active session’s `dashboard` capability and returns aggregate event metrics only; the dashboard’s event-metrics view subscribes to a 15-second coarse invalidation signal. `VITE_PLP_SUPABASE_ANALYTICS_EVENTS` remains off; when enabled, `/admin` selects the Supabase admin session and event-metrics view. Tournament summary and other admin workflows still use Convex. Full Vitest 4,488/4,488, typechecks, build, 49/49 offline route smoke, env safety, public artifact, and changed-file ESLint passed. SQL was not applied or transaction-tested: Supabase CLI/Docker are unavailable and the Clerk app link is missing. Gates remain 4/11; production untouched.

- **`(cfb2e4c)` — DEV Supabase analytics event writer (22 Nov 2026 WIB).** Added source-preserving projections for `analyticsEvents` / `analyticsCounters` and an idempotent, atomic event RPC. Public landing views and `/home` app opens can switch behind `VITE_PLP_SUPABASE_ANALYTICS_EVENTS` (off); private tables derive member identity from the request JWT, and rollback refuses to drop new Supabase writes. Full Vitest 4,480/4,480, both TypeScript checks, build, 49/49 offline route smoke, env safety, public artifact, and changed-file ESLint passed. SQL was not applied or runtime-tested: Supabase CLI/Docker and a valid Clerk app link are unavailable. Gates remain 4/11; production untouched.

- **`(31d55e6)` — Bound Hermes worker request-body reads (21 Nov 2026 WIB).** Replaced whole-body buffering with a streaming 4 KB byte cap; oversized chunks are cancelled and rejected before the worker can claim queue jobs. Tightened the RPC result type from `any` to `unknown`. The regression test proves the stream is cancelled at the cap and the RPC is untouched. Worker contract 11/11, full Vitest 4,458/4,458, typecheck, build, and 49/49 offline route smoke pass. This does not deploy or enable a dispatcher; the Hermes/Guardian gate remains blocked.

- **`(6c2b5a5)` — DEV Supabase public metrics on About (21 Nov 2026 WIB).** Extracted About’s public data reads into `useAboutPublicData`. With the explicit Supabase DEV landing-stats opt-in, it skips failing Convex settings/stats/assets reads, renders the shared public metrics, and uses the route’s existing local image and social defaults; production remains on Convex. Local browser rendered all four DEV stats and the full editorial page while Convex queries were disabled. Full Vitest 4,458/4,458, typecheck, build, and 49/49 offline route smoke passed; the route stays under its 250-line limit. No Vercel deploy or gate change.

- **`(fca87cb)` — DEV public tournament cards in Home fallback (21 Nov 2026 WIB).** Home reuses the existing public-card adapter and its `/turnamen` React Query key, skips the matching Convex list in selected Supabase DEV staging, and retains the data through the existing fallback. Local browser read the 200 DEV response and rendered `testroom` / `8 season tercatat`. The imported projection is not published to Realtime, so this remains a snapshot read. Full Vitest 4,457/4,457, typecheck, staging build, targeted ESLint, and 49/49 offline route smoke passed. No preview/production deployment; gates remain 4/11.

- **`(f5af756)` — Read-only Convex export deltas (21–22 Nov 2026 WIB).** Added privacy-safe document, generated-schema, and storage-blob comparison. The authenticated `mellow-ermine-742` CLI export from 22 Nov matches the Nov 17 and Nov 21 observations: zero inserts, updates, or deletions across 63,571 documents and 71 schemas; 137/137 media objects unchanged at 166,028,343 bytes with SHA-256 verified. This is an observation, not a frozen final export, and Supabase PROD target readback is unavailable, so `source_deltas_synced` remains blocked. No source or target writes were applied.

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
