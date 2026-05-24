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
| MVP candidate filter | `src/lib/mvp-candidates.ts` | `mvp-candidates.test.ts` (8) |
| Player Card result derivation | `src/lib/player-match-result.ts` | `player-match-result.test.ts` (15) |
| Copy Match Schedule text builder | `src/lib/share-match-schedule.ts` | `share-match-schedule.test.ts` (10) |
| Player card quote bank + role-pooled selector | `src/lib/share-quote-bank.ts` | `share-quote-bank.test.ts` (15) |
| Download share-card filename | `src/lib/share-card-filename.ts` | `share-card-filename.test.ts` (11) |

## Hard invariants (do not break)

- **5v5**: `splitTeams()` always produces teams of exactly 5 slots; `regenerateTeamAssignments` clears stale `teamName` before writing new ones; `clampActiveRoster` is the rendering safety net. **Server-side** capacity guards now also block restore (`updatePlayer`) and promote (`promotePlayerToTeam`) Convex mutations from creating a 6-active-player team — see `convex/active_team_guard.ts`.
- **Reset Teams clears bracket**: `resetTeamsForRoom` calls both `clearTeamAssignmentsForRoom` AND `resetBracket`. A previous regression had only the first running, so old bracket names persisted forever.
- **Random branded selection on every Split / Reshuffle**: `pickRandomBrandedTeams(N)`. Never `BRANDED_TEAMS.slice(0, N)`.
- **Nickname-primary**: `getDisplayName` returns nickname first; `getDisplayRole` returns assigned > main > secondary; never `Main / Secondary` after split.
- **Logos only at team-level**: collapsed match row, expanded roster team header (when shown), Daftar Player team accordion header, admin team-result card. Never on player rows.
- **No "5 player vs 5 player"** on collapsed match cards. Always 5v5 implicit.
- **Submission lock** is per-room: `plp-submitted-room-<code>-<roomId>`. Convex `submitPlayerToRoom` enforces room-scoped nickname dedupe (case + whitespace normalized).
- **Edge OG middleware** at `middleware.ts` (repo root) injects room-specific `<title>` / `og:title` / `og:description` / etc. for `/room/:roomCode` requests. Requires server-side env var `CONVEX_URL` on Vercel (NOT `VITE_CONVEX_URL`, which only exists in the browser bundle). Failure mode: returns the unmodified shell.
- **Use `<SoftSelect>` for every admin dropdown.** Native `<select>` cannot fully style its OPENED menu (Safari / Firefox / Chrome each draw their own OS picker), which breaks the soft-card visual language. The shared component lives at `src/components/ui/soft-select.tsx` — Radix-Select-backed, fully-styled trigger AND popover content. Compact `size="sm"` variant is the canonical inline picker for admin player rows. `tone="destructive"` for excluded statuses. Radix Select disallows `value=""` items — use a sentinel like `"__clear__"` or pass `value={undefined}` for placeholder state. The earlier `AppSelect` (native-select-with-styled-trigger) was a partial fix and has been removed.

## Convex schema fields that matter

- `players.teamName?: string` — set by Split Team, cleared by Reset Teams
- `players.assignedRole?: string` — final role chosen by the splitter
- `bracketMatches.teamAName / teamBName / winnerTeamName / etc.` — written when bracket is generated, cleared by Reset Teams via `resetBracket`

## Recent changes (newest first — keep ≤ 10 entries)

- **`(this commit)`** — Admin audit log + session label (lightweight accountability, NOT auth). New Convex table `auditLogs(roomId, action, actorLabel, targetType?, targetId?, targetLabel?, before?, after?, createdAt)` with index `by_roomId_createdAt`. New mutation `createAuditLog` (best-effort insert, never bubbles errors back to the calling admin action) and query `listAuditLogsByRoom` (latest 20). Pure helpers: `admin-session.ts` (11 specs) for the localStorage-backed admin label (default `Admin`, capped at 32 chars, SSR-safe), `audit-log-format.ts` (6 specs) for the `21.34 · Reza · Promote Cadangan · AquaAir → Ronda Midlane` line format. Admin UI: compact `AdminSessionLabelControl` in the dashboard header (button → input + Simpan/Batal); collapsed `AuditLogPanel` mounted next to the Room Health panel inside each room view. **Logged actions** (initial set, 13 keys): `room.create`, `team.split`, `team.regenerate`, `team.reset`, `player.status` (with before/after), `player.promote`, `player.delete`, `player.invalidate`, `player.restore_valid`, `player.edit`, `match.result`, `match.reset`, `match.mvp_set`, `match.mvp_clear`. **Best-effort guarantee**: a failed audit log write never blocks or rolls back the admin's actual mutation; one warning logs to console. Convex deployed (additive table + index, no migration needed for old rooms).
- **`92f880b`** — Admin Room Health panel (15 specs).
- **`940a1c8`** — Form typing perf fix (stable EMPTY_MATCHES fallback for memoized PublicParticipantList).
- **`824153e`** — Local time display for room schedule (viewer tz hint).
- **`5b1ac10`** — Server-side capacity guard for Promote Cadangan (6 specs).
- **`b4653af`** — Block restore that would overflow a team to 6 active players (12 specs).
- **`c04a18a`** — Scroll perf: GPU-layer promotion on fixed gradient + admin overlay.
- **`44bbd36`** — Admin dropdowns: SoftSelect (Radix) + cleaner row action group.
- **`5f65e95`** — Copy lineup placement fix.
- **`9bbc351`** — Quote bank: refactor into role pools (assignedRole-aware).

## Definition of Done for any task

- agent_rule.txt followed (TDD red→green, state machine documented)
- Tests added first; existing tests stay green
- `npm run typecheck` clean
- `npm run build` green
- Convex schema only changed additively (existing rows still validate)
- No data migration without explicit user approval
- Update **Recent changes** in this file
- Do NOT push (`git push`) without explicit user approval
