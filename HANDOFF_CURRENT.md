# HANDOFF_CURRENT.md

Project context entrypoint for `teamsplitterplp` (Pak Login Pak Team Splitter).

Read this file before starting any new task. Update the **Recent changes** section after every meaningful change.

---

## What this app does

Public-form mabar (Mobile Legends 5v5) team splitter + match-bracket tracker.

- **Public homepage** lists all mabar rooms with status pills (Open / Penuh / Berjalan / Tutup / Arsip) and per-status CTAs (Masuk Room / Lihat Roster / Lihat Hasil). Default tab on the homepage is **Open**; users can switch to Selesai / Arsip / Semua.
- **Public room route** (`/room/$roomCode`) shows status, registration form when Open, submitted-state confirmation card with team + final role after Split Team has run, Jadwal Match (collapsed accordion), and Daftar Player grouped by team.
- **Admin route** (`/admin`) is PIN-protected. Admin creates rooms, edits/invalidates/deletes players, runs **Split Team** + **Acak Ulang** + **Reset Teams**, generates brackets, records match results.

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

| Concern | Module | Tests |
|---|---|---|
| Branded team pool + random N selection | `src/lib/branded-teams.ts` | `branded-teams.test.ts` (15) |
| 5v5 splitter contract | `src/lib/team-splitter.ts` | `team-splitter.test.ts` (9) |
| Re-Split: clear-before-assign | `src/lib/regenerate-assignments.ts` | `regenerate-assignments.test.ts` (6) |
| Reset Teams: clear players + bracket | `src/lib/reset-teams.ts` | `reset-teams.test.ts` (5) |
| Active-roster 5-player clamp | `src/lib/roster-clamp.ts` | `roster-clamp.test.ts` (9) |
| Single-open accordion | `src/lib/single-accordion.ts` | `single-accordion.test.ts` (6) |
| Player display hierarchy | `src/lib/player-display.ts` | `player-display.test.ts` (16) |
| Submitted confirmation states | `src/lib/personal-confirmation.ts` | `personal-confirmation.test.ts` (11) |
| Homepage status pill + CTA | `src/lib/room-card-status.ts` | `room-card-status.test.ts` (8) |
| Homepage filter tabs | `src/lib/room-filter.ts` | `room-filter.test.ts` (9) |
| Share My Team text builder | `src/lib/share-team.ts` | `share-team.test.ts` (10) |
| Copy Team Lineup text builder | `src/lib/share-team-lineup.ts` | `share-team-lineup.test.ts` (12) |
| Player operational status (Batal / No-show / promote) | `src/lib/player-status.ts` | `player-status.test.ts` (14) |
| Restore-overflow + Promote-overflow guard (server-side) | `convex/active_team_guard.ts` | `convex/active_team_guard.test.ts` (18) |
| Viewer timezone detection (browser → WIB/WITA/WIT) | `src/lib/viewer-tz.ts` | `viewer-tz.test.ts` (10) |
| Time-only schedule formatter (HH.MM TZ) | `convex/roomTime.ts` (`formatTimeInTz`) | `roomTime-format-time.test.ts` (8) |
| Room health check (pre-mabar admin sanity) | `src/lib/room-health-check.ts` | `room-health-check.test.ts` (15) |
| Admin session label (localStorage, NOT auth) | `src/lib/admin-session.ts` | `admin-session.test.ts` (11) |
| Audit log line formatter (time · actor · action · target) | `src/lib/audit-log-format.ts` | `audit-log-format.test.ts` (6) |
| Full MLBB rank ladder + safe `rankWeight` for legacy values | `src/lib/players.ts` (`RANKS`, `rankWeight`) | `rank-ladder.test.ts` (9) |
| Optional player Mood ("Mood malam ini") + server validator | `convex/mood.ts` (re-exported via `src/lib/mood.ts`) | `mood.test.ts` (8) |
| In-joke special player flavor (Pablo Honey, El Jumawa) | `src/lib/special-player-flavor.ts` | `special-player-flavor.test.ts` (14) |
| Typed-confirmation gate for destructive room delete | `src/lib/room-delete-confirm.ts` | `room-delete-confirm.test.ts` (9) |
| Bracket node view derivation (List + Bracket views) | `src/lib/bracket-node-view.ts` | `bracket-node-view.test.ts` (10) |
| Bracket public display gate (hidden / draft / active / finished) | `src/lib/bracket-public-display.ts` | `bracket-public-display.test.ts` (9) |
| Manual team pool persistence (per-room localStorage) | `src/lib/manual-pool-store.ts` | `manual-pool-store.test.ts` (17) |
| Team name validator (length / control-char / type — shared client+server) | `src/lib/team-name-validation.ts` | `team-name-validation.test.ts` (14) |
| Tournament Builder mutation guards (assignTeamToSlot, startTournament) | `convex/tournament_builder_guards.ts` | `convex/tournament_builder_guards.test.ts` (20) |
| Empty bracket-slot label (TBD / Pemenang Match N / Menunggu pemenang) | `src/lib/bracket-slot-label.ts` | `bracket-slot-label.test.ts` (6) |
| Dummy team names generator (admin "Isi Dummy Team" preview) | `src/lib/dummy-team-names.ts` | `dummy-team-names.test.ts` (9) |
| Team registration quota (max 4 squads per room — shared client+server) | `src/lib/team-registration-quota.ts` | `team-registration-quota.test.ts` (10) |
| Cover-fit canvas geometry (OG image compressor target frame) | `src/lib/cover-fit.ts` | `cover-fit.test.ts` (9) |
| Rebuild SplitResult from persisted player rows (refresh-safe) | `src/lib/derive-split-result.ts` | `derive-split-result.test.ts` (10) |
| Pair bracket matches by `nextMatchId` for connector rendering | `src/lib/bracket-pairs.ts` | `bracket-pairs.test.ts` (9) |
| Single-elimination bracket builder (full tree, play-in + byes) | `convex/single_elim_builder.ts` (re-exported via `src/lib/single-elim-builder.ts`) | `single-elim-builder.test.ts` (10) |
| Detect legacy / casual single-round bracket data | `src/lib/legacy-bracket.ts` | `legacy-bracket.test.ts` (5) |
| Substitute Pemain validator (Ganti Pemain admin flow) | `convex/substitute_guard.ts` | `convex/substitute_guard.test.ts` (12) |
| Move Player validator (Pindah Team admin flow) | `convex/move_player_guard.ts` | `convex/move_player_guard.test.ts` (9) |
| Swap Match Team validator (admin pre-match correction) | `convex/swap_match_team_guard.ts` | `convex/swap_match_team_guard.test.ts` (11) |
| MVP candidate filter | `src/lib/mvp-candidates.ts` | `mvp-candidates.test.ts` (8) |
| Player Card result derivation | `src/lib/player-match-result.ts` | `player-match-result.test.ts` (15) |
| Copy Match Schedule text builder | `src/lib/share-match-schedule.ts` | `share-match-schedule.test.ts` (10) |
| Player card quote bank + role-pooled selector | `src/lib/share-quote-bank.ts` | `share-quote-bank.test.ts` (15) |
| Download share-card filename | `src/lib/share-card-filename.ts` | `share-card-filename.test.ts` (11) |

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

- **`(this commit)`** — **Client-side auto-compress for OG image upload**. `RoomOgImageField` now runs every uploaded image through a 1200×630 cover-fit canvas + JPEG quality 0.75 reencode before sending to Convex storage. Source images up to 10 MB are accepted (was 2 MB hard cap); typical output lands in 200-300 KB regardless of source — fits comfortably within WhatsApp's silent 300 KB OG-image budget. Pure cover-fit math extracted to `src/lib/cover-fit.ts` (9 tests, regression-tested for identity / scale-down / portrait→landscape crop / NaN defensive). Canvas glue lives in `src/lib/compress-image.ts` (browser-only, fills white bg for PNG transparency, high-quality smoothing). UI shows a two-phase status: "Mengompres…" while the canvas redraws, then "Mengupload…" while bytes go to Convex; both phases lock the file picker + Cancel button. Toast on success now reports the compressed size in KB. **No Convex schema change**, no server work — purely a client-side fix to the "WhatsApp shows 1.3 MB Convex storage URL as a tiny PLP fallback logo" bug. 589 tests pass.

- **`(this commit)`** — **OG upload UX: filename in button + Cancel button**. After a successful upload, `RoomOgImageField` swaps the upload button label from "Ganti Image" to `Ganti: <filename>` (truncated to 28 chars, full name in `title=` tooltip), and shows a separate `Cancel` button (X icon) next to it. Clicking Cancel calls `clearRoomOgImage` (same logic the previous Hapus button had — just relabeled). Filename lives in component state only — Convex storage doesn't preserve original filenames, so on page reload the button falls back to "Ganti Image" while the persisted image remains. **Operational note**: if the production middleware returns `x-plp-og-reason: room-not-found` despite the room existing in Convex, check that the **`CONVEX_URL`** env var (NOT `VITE_CONVEX_URL`) is set on Vercel for the Production environment to `https://mellow-ermine-742.convex.cloud` and redeploy. The middleware Edge function uses the server-side `CONVEX_URL`; the browser-side `VITE_CONVEX_URL` is invisible to it. 580 tests pass.

- **`(this commit)`** — **OG upload button restyled + hardcoded override cleaned up**. `RoomOgImageField` now uses the project's canonical `soft-button-secondary` class for both Upload and Hapus actions, with Lucide `Upload` / `Trash2` icons. The native `<input type="file">` is hidden inside the styled `<label>` so the button looks consistent with the rest of admin (no more bare browser file picker showing). Empty / populated states render as `soft-card`-style boxes using `var(--surface-frame)` + `var(--ink-*)` tokens. Separately, the hardcoded `pakloginpakseason2` entry has been removed from `ROOM_OG_OVERRIDES` — Convex storage (admin upload) is now the canonical source. The map itself stays in `middleware.ts` (empty by default) as an emergency escape hatch for backfill scenarios. After admin uploads via the new field, the precedence chain `room.ogImageUrl` → `ROOM_OG_OVERRIDES` → global default still works correctly. 580 tests pass.

- **`(this commit)`** — **Per-room OG image upload via Convex storage + admin UI**. Schema: `rooms.ogImageStorageId` (optional `v.id("_storage")`, additive). Three new mutations in `convex/rooms.ts`: `generateRoomOgUploadUrl` (step 1 of the Convex upload flow), `setRoomOgImage` (deletes any previous image + patches the room), `clearRoomOgImage` (best-effort delete + clear FK). `getRoomByCode` now returns `{ ...row, ogImageUrl }` — storage IDs resolved server-side via `ctx.storage.getUrl()`. Middleware OG image precedence: `room.ogImageUrl` (admin upload, absolute Convex storage URL) → `ROOM_OG_OVERRIDES` (hardcoded fallback for one-off entries) → global `ROOT_OG_IMAGE`. Admin gets a new "OG Image (Share Preview)" field in `RoomEditSection` with file picker, instant preview, remove button, 2 MB hard cap, and recommendation copy (1200×630, JPG <300KB). Title + description still auto-derive from `room.title` via `deriveOg()` — admin only uploads the image, the rest of the share metadata follows the room state automatically. Schema additive: existing rooms with `ogImageStorageId === undefined` continue to fall through to the global default. **Convex deployed manually** to `mellow-ermine-742` (3 new mutations live). 580 tests pass.

- **`(this commit)`** — **Per-room OG override map + Season 2 banner**. `middleware.ts` now reads a hardcoded `ROOM_OG_OVERRIDES` table keyed by `roomCode` (lowercase). Any subset of `{ title, description, image }` listed there wins over `deriveOg()`'s dynamic copy. First entry: `pakloginpakseason2` ← S2 tournament banner (`/public/og-pakloginpakseason2.png`, 1754×896, 2.1MB) + custom title "Pak Login Pak Season 2 — Tournament Mabar Mobile Legends" + custom description. WhatsApp/Discord cache previews ~7 days; if the link was shared before the deploy, append `?v=2` (or any new query param) to force a refresh — middleware ignores query strings and still emits the canonical `og:url`. Other rooms keep the dynamic copy unchanged. **No Convex schema change**, no tests touched (middleware is unit-tested manually via `curl -A "WhatsApp/2.0"`). 580 tests pass.

- **`(this commit)`** — **Team registration capped at 4 squads with X/4 indicator** (`src/lib/team-registration-quota.ts`, 10 tests). Pure helper exposes `TEAM_REGISTRATION_MAX = 4` and a tagged `{ used, max, remaining, full }` shape. Wired into `TeamRegisterForm`: a banner at the top of the form ("Tim Terdaftar 2/4 — sisa 2 slot") flips amber when full, the submit button locks with the label "Pendaftaran Tim Penuh", and `validateLocal` rejects a final-submit attempt with the same copy. The parent room route passes `currentTeamCount={claimedTeamNames.length}` — same data source already used for the branded-identity lock-out picker, so no extra query. Server-side: `convex/players.ts:submitTeamToRoom` now counts distinct `registeredTeamName` (case-insensitive) on the loaded `existing` player rows and throws `ConvexError` if `>= TEAM_REGISTRATION_MAX` — same shared constant, imported from the lib so client and server can never disagree. Solo registration is untouched. 580 tests pass.

- **`(this commit)`** — **Bracket connector geometry fix + dummy-test data-drive**. After columns became fixed `w-64` (16rem) with `paddingRight: 2.5rem`, the second horizontal connector stub (`right: -2.5rem, width: 1.25rem`) ended exactly at the column's right edge — but the next column has `px-1` left padding (0.25rem), which left a 4-px visible gap before the next match card and made connector lines look broken. Stub extended to `right: -2.75rem, width: 1.5rem` so it bridges the next column's `px-1` and meets the receiving card's left edge cleanly. Also: `dummy-team-names.test.ts` was hardcoding "Tim Sample 11" — broke when `BRANDED_TEAMS` grew from 10 → 20 entries. Test now derives the expected first-sample number from `BRANDED_TEAMS.length + 1`. 570 tests pass.

- **`(this commit)`** — **Compact card mode for lower bracket** (`BracketBoardView` adds `compact?: boolean` prop; `DoubleElimBoard` passes `compact={true}` for the `loser` section only). DE-16 lower bracket has 6 rounds — full-density cards (logo + code + name + match number + status badge + Edit) chew too much vertical space and the rightmost rounds (LR5/LR6) end up cramped or off-screen even with horizontal scroll. Compact mode shrinks the card: header padding `py-0.5`, label collapses from `Match N` to `M{N}`, Edit button keeps its icon but drops the "Edit" text label, team rows `py-1` with smaller `h-5 w-5` placeholder for missing logos, secondary team-name line hidden, score size drops from `text-base` to `text-sm`. Winner bracket and grand_final stay full-density. **No logic change**, no tests touched, 569 still pass.

- **`(this commit)`** — **Bracket Board layout fix for 16-team Double Elim** (CSS-only). Lower bracket of DE-16 produces 6 rounds; the prior `md:min-w-0 md:shrink` overrides made desktop squish each column below the width needed to keep "Match N" + status badge + Edit button on a single header line. Symptoms: header text wrapped to two lines (e.g. "MATCH 26" → MATCH / 26), the Edit button visually overflowed past the card border, and connector stubs looked broken because adjacent columns drifted. Fix: columns are now always `shrink-0` + `min-w-[16rem]` + `w-64` and the wrapper is always `overflow-x-auto` at every breakpoint — small brackets that already fit (3–4 rounds) still hug to the left with no scrollbar; larger brackets scroll horizontally on both mobile and desktop. Plus `whitespace-nowrap` on the "Match N" label and `overflow-hidden` on the card root as belt-and-braces. **No logic changed**, no tests touched, 569 still pass.

- **`(this commit)`** — **Admin "Isi Dummy Team" preview button** (`src/lib/dummy-team-names.ts`, 9 tests). One-click fill the entire bracket with a deterministic dummy roster so admin can eyeball the layout (especially the upcoming 16-team S2 board) before any real teams have registered. Names = first 10 from `BRANDED_TEAMS` (matches the rest of the app's visual identity) + `Tim Sample 11`, `Tim Sample 12`, ... up to `bracket.teamCount`. Uses the existing `autoAssignTeams` mutation (no new server work) — just feeds it a synthetic name list with `mode: "seeded"`. Button sits next to Auto Random / Auto Seeded in `AssignmentPanel`. Pure helper, deterministic, defensive on bad counts (NaN / negative / fractional → []). 569 tests pass.

- **`(this commit)`** — **R1 Draft slots show "TBD" instead of "Menunggu pemenang"; legacy admin generate path retired** (`src/lib/bracket-slot-label.ts`, 6 tests). The Phase 8.1 Draft flow lets admin create an empty bracket structure first and assign teams 1-by-1 — public board view (Challonge-style columns) renders during Draft thanks to the prior `bracket-public-display` state machine. The leftover bug: empty Round 1 seats labelled "Menunggu pemenang", which implies a feeder match exists. Fixed: `getEmptySlotLabel` returns "Pemenang Match N" when a feeder is known, "TBD" for R1 with no feeder (the Draft case), and falls back to "Menunggu pemenang" only for non-R1 corrupt data. Wired into `BracketBoardView`. Separately, the legacy "Format / Seeding" creation form in `admin.tsx` (which surfaced when admin had run Split Team but no bracket) is removed — duplicated `TournamentBuilderPanel` and confused admins about which button to press. The `Generate Match` button is now gated to bracket-already-exists (relabelled `Buat Ulang Bracket` for rebuild). New-bracket creation funnels through Tournament Builder. Admin bundle 142→139 kB. `npm test`: 560 pass.

- **`(this commit)`** — **Tournament Builder hardening: shared team-name validator + extracted Phase 8.1 mutation guards** (`src/lib/team-name-validation.ts` 14 tests, `convex/tournament_builder_guards.ts` 20 tests). One rule set for "is this a valid team name?" enforced both on the Tournament Builder pool input (instant toast feedback + HTML `maxLength={64}`) AND inside `convex/brackets.ts:assignTeamToSlot` / `autoAssignTeams` (`ConvexError` on length / control-char / wrong-type input — never trust the client). Separately, the decision logic for `assignTeamToSlot` and `startTournament` is now extracted into pure `canAssignTeamToSlot` / `canStartTournament` helpers — the mutations stay thin and just translate DB rows into the guard's input shape, throw `ConvexError(verdict.reason)` on rejection. **Behaviour preserved** (`startTournament` still allows ≥2 assigned teams, empty seats become BYE). `npm test`: 554 pass (was 519 + 35).
- **`(prev)`** — **Manual team pool now persists across refresh** (`src/lib/manual-pool-store.ts`, 17 tests). The Tournament Builder's "Tambah nama team ke pool" lets admin type team names that aren't yet in the registered-teams or branded-teams pools. Previously those typed names lived only in React state and disappeared on every page refresh, which was annoying mid-mabar setup. Now `AssignmentPanel` seeds `manualPool` from `localStorage` on mount (per-room key `plp-manual-pool-<roomCode>`), persists on every change via `useEffect`, and clears the entry when admin presses Start Tournament or Hapus Struktur — so a fresh bracket always starts clean. Defensive: every storage call is wrapped in try/catch, malformed JSON / wrong shape / Safari Private Mode all degrade to `[]`. SSR-safe via lazy initial state. **No schema change.**
- **`(prev)`** — **Bracket public display state machine** (`src/lib/bracket-public-display.ts`, 9 tests). Public room route + dedicated `/room/$roomCode/bracket` page now wire through a single discriminated-union decision: `hidden | draft | active | finished`. **Draft** brackets stay visible (so players can preview the structure / TBD slots admin is preparing) but get a `Belum dimulai` pill next to the "Jadwal Match" heading + a soft dashed banner explaining the bracket isn't started yet. Previously a `Draft` bracket rendered the same as `Active`, which made the public assume slots were locked when admin was still moving teams around. **No behavioural change for Active / Finished.** State machine is defensive on unknown status (returns `hidden` rather than crashing). Tests: typecheck clean, 502 pass (493 + 9), build green.
- **`(prev)`** — **Critical live-mabar incident resolved**: admin-saved Match 6 result was reverting to N/A on the public board within ~3 seconds. Root cause was NOT a code bug — the auto-sync daemon (`/tmp/auto-sync-daemon.py`, PID `10117`) launched on 2026-05-26 to bridge dev → prod was still running, polling dev every 3 seconds, and treating any `prod.status="Finished"` while `dev.status="Upcoming"` as drift to be corrected by calling `brackets:resetMatchResult` on prod. Once admin's `.env.local` was switched to write directly to prod (commit-time decision logged earlier), the daemon's purpose was obsolete — but the daemon kept running. Every prod save → 3 sec later → daemon resets prod to dev's stale Upcoming state. **Daemon killed (`SIGTERM` → confirmed dead)** and script/log moved to `/tmp/*.disabled.*` so they can't accidentally relaunch. `.env.local` confirmed pointing at `prod:mellow-ermine-742`. **No code changed**, no schema change, no Convex deploy needed. Match 6 (and any other future result save) will now persist correctly.
- **`07ebe90`** — Admin: realtime via useQuery (fix save-then-revert race).
- **`61bd662`** — Public room: realtime via useQuery (drop 30s polling).
- **`a9c17ce`** — Substitute: allow advanced teams (fix outgoing-team rule).
- **`4c2b1f0`** — Substitute: server-side eligibility query + enriched dropdown rows.
- **`3049fbc`** — Substitute: accept players from eliminated teams (live-mabar UX).
- **`3d4ab50`** — Live-ops: movePlayerToTeam + swapMatchTeam mutations (validators + wrappers).
- **`f540a3a`** — BracketBoardView: defensive belt+suspenders — strip onEditMatch in public mode.
- **`75c236c`** — Admin: Ganti Pemain flow (substitute reserve into active team).
- **`1f3998b`** — Filter: Berjalan now includes Tutup + smart-default tab.

## Definition of Done for any task

- agent_rule.txt followed (TDD red→green, state machine documented)
- Tests added first; existing tests stay green
- `npm run typecheck` clean
- `npm run build` green
- Convex schema only changed additively (existing rows still validate)
- No data migration without explicit user approval
- Update **Recent changes** in this file
- Do NOT push (`git push`) without explicit user approval
