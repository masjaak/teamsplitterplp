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
- Convex (`mellow-ermine-742`) as the backend — schema in `convex/schema.ts`
- Vitest for testing — **194 tests** at this commit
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

- **`(207b507)` — DEV first-time profile-create RPC (20 Nov 2026).** Added a `CompleteProfilePage` create-only opt-in to `public.plp_create_member_profile_v1`; the JWT subject owns the write, the public wrapper is `SECURITY INVOKER`, and the private fixed-search-path definer performs the transaction. It validates onboarding/eligibility, serializes owner and nickname checks, writes the typed profile/self projection, verification audit, per-reviewer notification rows, and a suppressed Hermes job. The SQL contract passed with synthetic JWT claims inside a rollback; data counts remained unchanged. The runtime control and both UI flags are off because the pinned adminAccess snapshot has zero Clerk subject mappings. Real TPA/session, dashboard notification readback, and registration completion are NOT VERIFIED. Full Vitest 4,425/4,425, typecheck, build, and 49/49 route smoke pass; gates remain 4/11 and production is untouched.

- **`(dc87b31)` — Staged Supabase member-profile reads across the app (20 Nov 2026).** All eight `profiles.getMyProfile` callers now share one DEV-only Clerk-token adapter; the root gate also subscribes to the owner row through Supabase Realtime and invalidates the common query. Migrations `20261120072626` and `20261120073211` expanded the owner-only projection, verified all 873 snapshot rows, and added the table to `supabase_realtime`. Tests cover backend selection, strict data shape, owner RLS/grants, and subscription auth/filter/cleanup. Full Vitest: 4,420/4,420; typecheck, build, 49/49 route smoke, env-safety, and public-artifact checks passed. Real Clerk TPA/JWT and authenticated Realtime remain unverified. Profile writes and `signedUsers.upsertCurrentUserSeen` still use Convex. Feature flag off; gates remain 4/11; no deployment or production changes.

- **`(b9ab1c5)` — Staging Supabase member shell-gate read (20 Nov 2026).** Added DEV projection fields for profile admission and connected `SignedInWithProfileGate` behind `VITE_PLP_SUPABASE_MEMBER_SELF=true`; it uses a Clerk session token, keeps ownership in RLS, and sends errors to the route boundary instead of redirecting to onboarding. DEV source parity and synthetic owner-RLS/grant checks passed (873 rows). Full Vitest: 4,414/4,414; typecheck, build, and 49/49 offline route smoke passed. Real Clerk TPA/session acceptance is not verified. The flag is off; child profile reads/writes and `signedUsers.upsertCurrentUserSeen` still use Convex. Gates remain 4/11; no production changes.

- **`(920055e)` — Staged public tournament-detail read + Realtime (20 Nov 2026).** Added the DEV-only `plp_public_tournament_detail_v1` projection from the private typed tournament tables, with trigger refresh, public read-only RLS, and a filtered Realtime stream. The `/tournament/$tournamentId` and player routes can use it behind `VITE_PLP_SUPABASE_PUBLIC_TOURNAMENT_DETAIL`; the flag is not enabled in the deployed preview or production. Historical variant fields needed by the detail projection were restored from the private compatibility snapshot. Full Vitest: 4,413/4,413; typecheck, build, 49/49 route smoke, 9/9 Data API safety probes, rollback SQL contract, live DEV adapter read and live Realtime event passed. The live read returned 2 tournament details, 3 stages, 64 participants and 63 matches. The public `/turnamen` list also rendered 8 Supabase DEV cards at 1440px and 390px without overflow. An authenticated browser detail test remains blocked by the real Clerk session/profile gate; no test member credentials are present. Gates remain 4/11 and no production cutover occurred.

- **`(060f3c6)` — DEV portal Realtime + safer source delta checks (20 Nov 2026).** Added a public-safe status stream and private-settings trigger. The rollback SQL contract passed and an anonymous Realtime WebSocket received the real status projection update; only `portalUpdatedAt` changed during the smoke and its original value was restored. A DEV-only admin adapter is gated off pending a real login/session verification. The delta comparator now checks each baseline collection against its pinned manifest count; 9/9 comparator tests pass. Validation: 4,405 Vitest tests, typecheck, build, 49/49 isolated route smoke, 8/8 Supabase Data API probes, 3/3 collection parity tests, and a live read-only DEV Data API preflight passed. Protected preview `dpl_GYAFnb7an1aU7c2CMTVRzuppU4a5` is READY, SSO-protected, and has zero aliases; its local prebuilt artifact was built from clean `ecc67a6`. Browser access remains unverified because no protection bypass/share link was created. The anonymous `/room/c4g5jm` UI smoke cannot render while ambient settings and badge queries still require Convex; both `mellow-ermine-742` and `hardy-panther-832` log the free-plan-disabled error. The R2 media proxy also needs a DEV-bucket-scoped read token stored as a Supabase function secret; the local Wrangler CLI is unauthenticated. The owner is restoring Convex. Gates remain 4/11; no production cutover or database changes.

- **`(f77adb5)` — Keep portal status on the matching writer (20 Nov 2026).** Added a separate `VITE_PLP_SUPABASE_PORTAL_STATUS` gate so staged `PortalGate` stays on Convex until the settings writer moves; the public DEV RPC remains available to the Data API preflight. Full Vitest, typecheck, build, and 49-route offline smoke passed. The refreshed SSO-protected preview passes the portal-status preflight; Clerk TPA still awaits owner dashboard sign-in. Current gates and blockers: [MIGRATION-STATUS-2026-11-20.md](docs/migration/MIGRATION-STATUS-2026-11-20.md). No production changes.

- **`(fb3a18c)` — DEV Supabase room registration slice (20 Nov 2026).** Added a transaction-safe public registration RPC, sanitized roster projection, and an app adapter behind an explicit flag. SQL contract and anonymous PostgREST/Realtime smoke passed; test rows were removed. The flag is enabled only on a protected preview; Clerk TPA remains unverified and production still uses Convex. Current gates and blockers: [MIGRATION-STATUS-2026-11-20.md](docs/migration/MIGRATION-STATUS-2026-11-20.md). Do not cut over or run unattended `supabase db push`.

- **`(prev)`** — Removed two unreferenced `" 2"` merge-artifact copies that made the admin mutation guard and client error-handling scan inspect dead code. Full suite: 3,037 tests pass; production build and 36-route browser smoke pass.

- **`(this commit)`** — **Phase 4a: Add to Calendar (URL + ICS, no OAuth)**. Pure helpers `src/lib/calendar.ts` + 15 tests in `calendar.test.ts` (formatDateForCalendar UTC string, resolveEndAt with 4h default, buildGoogleCalendarUrl `?action=TEMPLATE`, buildIcsContent RFC 5545 compliant with CRLF + escape + folding, downloadIcs blob). `<AddToCalendarButton>` component (3 variants: primary/ghost/icon) with dropdown popup offering Google Calendar (new tab pre-filled URL) + Apple/Outlook (.ics download). Wired on `/room/$roomCode` (after RsvpCard, ghost variant) and `/jadwal` row icon variant with `e.stopPropagation()` wrapper to avoid Link nav. **Phase 4b (full Google Calendar OAuth + auto-sync) on HOLD** — needs user setup of Google Cloud Console (1-2 hrs) + Convex+Clerk JWT integration first. Phase 4a covers 95% of community value (works on Apple/Outlook/Samsung too) without external prep. 675 tests pass.

- **`(prev)`** — **Phase 3: Tournament RSVP / Availability**. Schema additive `tournamentResponses(clerkUserId, roomId, response: yes|no|maybe, note?, timestamps)` with indexes by_clerkUserId_roomId + by_roomId. `convex/tournamentResponses.ts`: 3 public queries (getMyResponse, summarizeResponses, listResponsesForRoom with profile join) + 2 mutations (setMyResponse upsert, clearMyResponse). PUBLIC_BY_DESIGN allowlist updated. Frontend: `<RsvpCard>` member-side at `/room/$roomCode` (3 buttons + optional 200-char note + live summary), `<RsvpSummaryAdmin>` admin-side at `/admin/bracket/$roomCode` header (compact pills + expandable detail list with nickname/role/rank/note). Hidden for guests (component returns null when !user).

- **`(prev)`** — **Phase 2: Profile system + Mobile shell + PWA**. Schema additive `profiles(clerkUserId, whatsappName, ingameNickname [unique], mobileLegendId, mainRole, secondaryRole?, currentRank, participationStatus, allowNotifications, calendarConnected, registrationMode, avatar?, timestamps)`. `convex/profiles.ts`: getMyProfile, checkNicknameAvailable, createProfile, updateProfile. `<SignedInWithProfileGate>` redirects to `/complete-profile` if profile null. `/profile` view+edit shared `<ProfileForm>` with `<SoftSelect>` (Radix-Select-backed, NONE_VALUE sentinel for empty). **Avatar overlap-card style**: profile.tsx redesigned with `<UserButton>` (96-112px) absolutely-positioned poking 50% above card top edge + small pencil overlay (28px) at bottom-right (matches user-provided ID-badge ref). 3-stat pills (rank/role/member-since) inside card. `<MobileShell>` 5-tab bottom nav (Home/Jadwal/Map/History/Profil) with safe-area iOS notch padding. Stub routes `/jadwal` `/map` `/history`. PWA: manifest.webmanifest with cream `#F8F7F4` theme + bg, icons composited via Python+PIL (logo on cream square, no transparent corners → iOS no white frame), apple-touch-startup meta, manual `public/sw.js` (now v5 — cache-first hashed assets, network-first HTML, stale-while-revalidate other GET). `<PlpSplash>` boot splash with logo pop animation (700ms cubic-bezier 0.34,1.56) + tagline "Mabar dulu, kantor mah urusan nanti" + Pak Login Pak wordmark. **Single splash render path** (combined `!useAuth().isLoaded || !bootHoldElapsed` — was bug: dual ClerkLoading/timer → animation re-trigger). Splash min hold 800ms (down from 1.8s) for faster perceived boot. Resource hints (preconnect Clerk + Google Fonts, dns-prefetch Convex). **Poppins font** replacing Inter globally.

- **`(prev)`** — **Phase 1: Clerk authentication + Staging environment**. Branch `staging` from main (auto-deploys to `staging-teamsplitterplp.vercel.app`). Convex preview deployment `hardy-panther-832` (separate from prod `mellow-ermine-742`). Vercel env scoped: VITE*CONVEX_URL Production→mellow-ermine-742, Preview/staging→hardy-panther-832 (Sensitive=OFF for VITE* inline). Clerk `@clerk/tanstack-react-start` installed, app_3E5G2PzXg65ShKIakIn0z2rSf6E. ClerkProvider in `<body>`. Path-based detection for `/sign-up` (uses `<Show when="signed-in">`/`<Show when="signed-out">` not SignedIn). SSO callback hash overlay `<PlpLoadingScreen>` during OAuth handshake. CSP updated (clerk.accounts.dev, clerk.com, challenges.cloudflare.com Turnstile, accounts.google.com, github.com + 'unsafe-eval' for Clerk SDK). Standalone /sign-in /sign-up route files removed (Clerk handles via hash routing). `STAGING.md` doc added.

- **`(prev)`** — **Home tab + Community Settings (Phase 2 supporting)**. Schema additive `communitySettings` singleton (heroImageStorageId, introText, sosmedLinks array of {platform,username,url}, adminWhatsappNumber, championPhotoStorageId, championTeamName, championCaption). `convex/community.ts`: getCommunitySettings (public Q resolves storage IDs to URLs) + 5 admin mutations. `<HomeTab>` at `/` (root): hero greeting w/ admin banner, "Apa itu PLP" intro card with 3 stats, Tournament CTA → /jadwal, 5 sosmed cards (Discord/Instagram/Threads/YouTube/TikTok all @pakloginpak default with brand-colored inline SVG icons), Champion showcase placeholder, Quick actions (Update Profil, Lapor Admin via WhatsApp). Old Landing rooms list moved to `/jadwal` with full filter tabs preserved. Admin route `/admin/community` with hero+champion image upload, intro text editor, sosmed link inputs per platform, WhatsApp number validator. Default content draft when settings null.

- **`(prev)`** — **Hybrid security hardening** (3 phases A/B/C, completed earlier). `adminSessions`, `requireAdmin(ctx, adminToken)`, username/password login, sessionStorage 12h tokens, `useAdminMutation`, and capability guards are established. Admin sub-routes use shared `<AdminLoginGate>` and `getCurrentAdmin` resolves the linked Admin reactively. Admin provisioning now uses Superadmin-generated one-time invitation PINs.

- **`(prev)`** — **Geocode cache TTL + lazy xlsx**. Pure helpers `evaluatePinAttemptRateLimit` and `evaluateGeocodeFreshness`, 90 days for hits, 7 days for misses, auto-migrate v1→v2, negative-result caching. `admin_.distribution.tsx` lazy-loads xlsx via dynamic import in upload handler — saved ~300KB on first paint of `/admin/distribution`.

- **`(prev)`** — **Bracket UI: Auto vs Manual scheduling toggle (per-room localStorage, default manual)**. `autoRescheduleIfNeeded` with diff-filter to avoid redundant `setMatchTimesBulk`. Calendar input hidden in Auto mode. `<TeamLineupSheet>` mobile bottom drawer with onClose ref pattern. Accordion `onKeyDown` guard against bubbled keyboard from nested team buttons. Lineup feature wired on /admin/bracket, /room/:code/bracket, /room/:code.

- **`(prev)`** — **Portal maintenance toggle (Hybrid C)**. portalStatus/portalMessage/portalSubtext on mabarSettings. `setPortalStatus` admin-gated. Defense-in-depth in `submitPlayerToRoom`/`submitTeamToRoom`. `<PortalGate>` overlays homepage + /room/:code. Bracket/map/team-detail stay open. Admin toggle card with red/green semantics.

- **`(prev)`** — **Bracket Match dedicated route** at `/admin/bracket/$roomCode` with shared Admin session auth, reactive room+players, derived splitResult+brandedSelection. Replaced inline `<BracketSection>` on /admin with `<BracketMatchCta>` reactive state badge. Bracket Match link in admin nav. Fixed pre-existing setUnlocked bug via Dashboard onLogout prop.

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
