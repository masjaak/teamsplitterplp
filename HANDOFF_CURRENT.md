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
| MVP candidate filter | `src/lib/mvp-candidates.ts` | `mvp-candidates.test.ts` (8) |
| Player Card result derivation | `src/lib/player-match-result.ts` | `player-match-result.test.ts` (15) |
| Copy Match Schedule text builder | `src/lib/share-match-schedule.ts` | `share-match-schedule.test.ts` (10) |
| Player card quote bank + selector | `src/lib/share-quote-bank.ts` | `share-quote-bank.test.ts` (13) |
| Download share-card filename | `src/lib/share-card-filename.ts` | `share-card-filename.test.ts` (11) |

## Hard invariants (do not break)

- **5v5**: `splitTeams()` always produces teams of exactly 5 slots; `regenerateTeamAssignments` clears stale `teamName` before writing new ones; `clampActiveRoster` is the rendering safety net.
- **Reset Teams clears bracket**: `resetTeamsForRoom` calls both `clearTeamAssignmentsForRoom` AND `resetBracket`. A previous regression had only the first running, so old bracket names persisted forever.
- **Random branded selection on every Split / Reshuffle**: `pickRandomBrandedTeams(N)`. Never `BRANDED_TEAMS.slice(0, N)`.
- **Nickname-primary**: `getDisplayName` returns nickname first; `getDisplayRole` returns assigned > main > secondary; never `Main / Secondary` after split.
- **Logos only at team-level**: collapsed match row, expanded roster team header (when shown), Daftar Player team accordion header, admin team-result card. Never on player rows.
- **No "5 player vs 5 player"** on collapsed match cards. Always 5v5 implicit.
- **Submission lock** is per-room: `plp-submitted-room-<code>-<roomId>`. Convex `submitPlayerToRoom` enforces room-scoped nickname dedupe (case + whitespace normalized).
- **Edge OG middleware** at `middleware.ts` (repo root) injects room-specific `<title>` / `og:title` / `og:description` / etc. for `/room/:roomCode` requests. Requires server-side env var `CONVEX_URL` on Vercel (NOT `VITE_CONVEX_URL`, which only exists in the browser bundle). Failure mode: returns the unmodified shell.

## Convex schema fields that matter

- `players.teamName?: string` — set by Split Team, cleared by Reset Teams
- `players.assignedRole?: string` — final role chosen by the splitter
- `bracketMatches.teamAName / teamBName / winnerTeamName / etc.` — written when bracket is generated, cleared by Reset Teams via `resetBracket`

## Recent changes (newest first — keep ≤ 10 entries)

- **`(this commit)`** — Player Card Result Mode (Phase 4 of the result system). Pure `derivePlayerMatchResult({playerId, playerTeamName, playerStatus, matches, resolveCode})` helper (15 specs) returns `{status, result, scoreLabel, teamCode, opponentCode, isMvp, mvpPlayerId, matchId}`. State machine: `none` (no team / Cadangan / Batal / No-show / no match) → keeps current MISI card; `pending` (match upcoming) → keeps MISI card; `finished` → switches card to **HASIL MATCH** layout: WIN (subtle green) / LOSE (neutral grey) pill + score from player perspective + ★ MVP badge if `mvpPlayerId === playerId`. Quote demoted to small italic supporting line under the result. Score label format: `<myCode> myScore - opScore <opCode>`. No KDA, no fight participation, no awards.
- **`4f784f4`** — Optional MVP per bracket match (Phase 3): additive `mvpPlayerId` on bracketMatches + `setMatchMvp` mutation + admin select + public expanded-match badge.
- **`5660b08`** — QA fix: admin desktop status dropdown + scroll perf (`background-attachment` removal + `React.memo` on public sections).
- **`239f58a`** — Vercel Edge Middleware: room-specific OG meta for `/room/:code`. Requires `CONVEX_URL` env on Vercel.
- **`712aa75`** — admin player status + promote cadangan flow (Batal / No-show).
- **`0aae558`** — 100-quote bapak-bapak bank for the Player Team Card with deterministic uniqueness.
- **`1e6cfb9`** — Pre-Tuesday stability: 30/32-player splitter regression specs + Copy Match Schedule helper (10 specs).
- **`1cc8362`** — Player Team Card layout rebalance v2.
- **`86b9573`** — Player Team Card layout rebalance v1.
- **`4d84299`** — Player Team Card visual refinement.

## Definition of Done for any task

- agent_rule.txt followed (TDD red→green, state machine documented)
- Tests added first; existing tests stay green
- `npm run typecheck` clean
- `npm run build` green
- Convex schema only changed additively (existing rows still validate)
- No data migration without explicit user approval
- Update **Recent changes** in this file
- Do NOT push (`git push`) without explicit user approval
