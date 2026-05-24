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
| Copy Match Schedule text builder | `src/lib/share-match-schedule.ts` | `share-match-schedule.test.ts` (10) |
| Download share-card filename | `src/lib/share-card-filename.ts` | `share-card-filename.test.ts` (11) |

## Hard invariants (do not break)

- **5v5**: `splitTeams()` always produces teams of exactly 5 slots; `regenerateTeamAssignments` clears stale `teamName` before writing new ones; `clampActiveRoster` is the rendering safety net.
- **Reset Teams clears bracket**: `resetTeamsForRoom` calls both `clearTeamAssignmentsForRoom` AND `resetBracket`. A previous regression had only the first running, so old bracket names persisted forever.
- **Random branded selection on every Split / Reshuffle**: `pickRandomBrandedTeams(N)`. Never `BRANDED_TEAMS.slice(0, N)`.
- **Nickname-primary**: `getDisplayName` returns nickname first; `getDisplayRole` returns assigned > main > secondary; never `Main / Secondary` after split.
- **Logos only at team-level**: collapsed match row, expanded roster team header (when shown), Daftar Player team accordion header, admin team-result card. Never on player rows.
- **No "5 player vs 5 player"** on collapsed match cards. Always 5v5 implicit.
- **Submission lock** is per-room: `plp-submitted-room-<code>-<roomId>`. Convex `submitPlayerToRoom` enforces room-scoped nickname dedupe (case + whitespace normalized).

## Convex schema fields that matter

- `players.teamName?: string` — set by Split Team, cleared by Reset Teams
- `players.assignedRole?: string` — final role chosen by the splitter
- `bracketMatches.teamAName / teamBName / winnerTeamName / etc.` — written when bracket is generated, cleared by Reset Teams via `resetBracket`

## Recent changes (newest first — keep ≤ 10 entries)

- **`(this commit)`** — Pre-Tuesday stability pass: explicit 30-player and 32-player splitter regression specs (6 teams of 5; +0/+2 reserve). Added Copy Match Schedule — pure `buildMatchScheduleText` helper (10 specs) and a small "Copy jadwal" pill on the public Jadwal Match section header. Renders rounds grouped, codes for upcoming/active matches, "BYE - <team>" for byes, "<code> A - B <code> (<winner> menang)" for finished matches. Empty state emits "Jadwal belum tersedia". No schema / behavior changes.
- **`1cc8362`** — Player Team Card layout rebalance v2: matchup is now the visual hero — logos enlarged to 220 px each (was 170), "VS" to 60 px font-weight 900, caption to 30 px. Identity compacted (logo 200, nickname 56, team name 24, role pill 20) and gets its own `border-bottom` divider. Layout swapped from `gap + marginTop:auto` to `justifyContent: space-between` so the canvas height drives the rhythm — the empty void above the footer is gone. Card size unchanged at 1080×1350.
- **`86b9573`** — Player Team Card layout rebalance v1: match logos 120→170, "VS" to 44 px, footer enriched with two-line meta strip.
- **`4d84299`** — Player Team Card visual refinement: top branding eyebrow + accent "PLAYER CARD" tag, role pill in team-accent color, logo-vs-logo match section.
- **`3d59522`** — Download Player Team Card: 1080×1350 PNG via dynamically-imported `html-to-image`.
- **`c9367ac`** — Copy Team Lineup feature: pure helper (12 specs).
- **`0056b69`** — Share My Team feature: pure helpers (10 specs).
- **`a5fcd62`** — admin mobile player list: replaced N×`.soft-card p-4` with one `soft-card-flat` + `divide-y` rows.
- **`765ba38`** — soft 3D raised card visuals: token-level lift.
- **`3615751`** — homepage filter tabs (Open default).

## Definition of Done for any task

- agent_rule.txt followed (TDD red→green, state machine documented)
- Tests added first; existing tests stay green
- `npm run typecheck` clean
- `npm run build` green
- Convex schema only changed additively (existing rows still validate)
- No data migration without explicit user approval
- Update **Recent changes** in this file
- Do NOT push (`git push`) without explicit user approval
