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
| Rebuild SplitResult from persisted player rows (refresh-safe) | `src/lib/derive-split-result.ts` | `derive-split-result.test.ts` (10) |
| Pair bracket matches by `nextMatchId` for connector rendering | `src/lib/bracket-pairs.ts` | `bracket-pairs.test.ts` (9) |
| Single-elimination bracket builder (full tree, play-in + byes) | `convex/single_elim_builder.ts` (re-exported via `src/lib/single-elim-builder.ts`) | `single-elim-builder.test.ts` (10) |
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
- **Use `<SoftSelect>` for every admin dropdown.** Native `<select>` cannot fully style its OPENED menu (Safari / Firefox / Chrome each draw their own OS picker), which breaks the soft-card visual language. The shared component lives at `src/components/ui/soft-select.tsx` — Radix-Select-backed, fully-styled trigger AND popover content. Compact `size="sm"` variant is the canonical inline picker for admin player rows. `tone="destructive"` for excluded statuses. Radix Select disallows `value=""` items — use a sentinel like `"__clear__"` or pass `value={undefined}` for placeholder state. The earlier `AppSelect` (native-select-with-styled-trigger) was a partial fix and has been removed.

## Convex schema fields that matter

- `players.teamName?: string` — set by Split Team, cleared by Reset Teams
- `players.assignedRole?: string` — final role chosen by the splitter
- `bracketMatches.teamAName / teamBName / winnerTeamName / etc.` — written when bracket is generated, cleared by Reset Teams via `resetBracket`

## Recent changes (newest first — keep ≤ 10 entries)

- **`(this commit)`** — **Architecture fix**: bracket generator now creates the FULL tree upfront (every round, every match, with `nextMatchId` + `nextSlot` linking) instead of lazily creating round 2+ as winners came in. Root cause: with 10 teams, the old generator only inserted round-1 matches at create time → admin saw 5 matches all labeled "Final" because round 1 WAS the highest existing round. New pure helper `buildSingleEliminationStructure` (10 specs) implements proper play-in + bye + advancement: 10 teams → Play-In (2 matches, 4 teams play, 6 get bye) → QF (4 matches) → SF (2 matches) → Final (1 match) = 9 matches across 4 rounds. `createBracketFromGeneratedTeams` now does a 2-pass insert (all matches without nextMatchId, then patches the cross-references). `maybeAdvanceRound` replaced by `propagateWinner` (single-target patch on the linked next match's slot). `resetMatchResult` cascade now CLEARS downstream slots + reverts dependent finished matches instead of deleting future-round rows. Bracket Board renders empty downstream slots as `Pemenang Match X` (resolved via a feederMap), so the bracket structure is obvious before any results come in. **No schema change** — `nextMatchId` + `nextSlot` were already in the schema, just not used. Convex deployed.
- **`ab863fd`** — Admin: Bracket Board with real connector lines (true tournament layout).
- **`7a5731b`** — Critical: lock split teams across refresh (no re-randomization, 10 specs).
- **`67ab26a`** — Admin: redesign Bracket Board into real visual bracket overview.
- **`c504a1c`** — Admin: rename bracket toggle to [Editor] [Bracket Board] + visual polish.
- **`3f48443`** — Admin: simplified read-only Bracket View alongside List View (10 specs).
- **`37aa97a`** — Admin: cascade-delete room with typed-roomCode confirmation (9 specs).
- **`3c71100`** — Player Card: optional Mood + in-joke special player flavor.
- **`5ddeda6`** — Full practical MLBB rank ladder (9 specs).
- **`446ea1e`** — OG middleware: verified working in production + diagnostic headers.

## Definition of Done for any task

- agent_rule.txt followed (TDD red→green, state machine documented)
- Tests added first; existing tests stay green
- `npm run typecheck` clean
- `npm run build` green
- Convex schema only changed additively (existing rows still validate)
- No data migration without explicit user approval
- Update **Recent changes** in this file
- Do NOT push (`git push`) without explicit user approval
