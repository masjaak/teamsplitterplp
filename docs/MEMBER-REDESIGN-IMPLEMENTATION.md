# Member redesign implementation log

Task `PLP-MEMBER-APP-REDESIGN-V01`. Branch `redesign/member-app-v01`, worktree
`/Users/masjak/Developer/teamsplitterplp-member-redesign`, based on local `production/plp-canonical` `96be682`.
Mapping and deviations: `docs/MEMBER-DESIGN-MAPPING.md`.

## Preflight (2026-11-27)
- Hotfixes `85620dc 3ab8435 ba11420 dcdf26b`: all ancestors of `96be682` (verified with `git merge-base --is-ancestor`).
- Local canonical is **19 commits ahead of `origin/production/plp-canonical`, 0 behind**. Remote is stale; not pushed or reset by this workstream.
- Canonical worktree had no uncommitted changes.

## Batch 1 — design extraction / baseline
- Done: tokens, frame inventory, frame→route map, missing-frame inventory (see mapping doc).
- Not done: Pencil MCP connection (none available), fresh screenshots of the current app, authenticated performance baseline.

## Batch 2 — tokens + shell (DESIGN-03 partial, DESIGN-04 partial)
- `src/styles/member-redesign.css`: Pen variables as `--m-*` tokens; header, desktop nav, mobile nav, icon button, focus ring, gutters, reduced motion. Scoped under `body .plp-app-shell` (landing/admin unaffected; asserted by test).
- `MobileShell.tsx`: removed `PLP / ONLINE` marker (no frame), 32px logo, selected indicator bar on the active mobile item. Pending-review tab set unchanged.
- Tests: `src/styles/member-redesign.test.ts` (new, written first, red→green); `MobileShell.responsive.test.ts`, `visual-system.test.ts` updated for the intentional changes. Full suite 4621/4621, `tsc` clean, `npm run build` ok.
- Not verified: rendered screenshots against Pen frames (member routes require a signed-in Clerk session).

## Next
Home (`/home`) from Gux6j/OGo6M, then Passport/Edit, then remaining screens per mapping. Auth/onboarding wait for owner decision on missing frames.
