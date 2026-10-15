# Tournament V2 visual review

**Captured:** 2026-10-11, local feature worktree

**Runtime:** `http://127.0.0.1:4175/` via `qa/tournament-v2/vite.config.ts`

**Evidence:** 90 matrix screenshots plus a 10-screen fixture-refactor smoke set and their JSON metrics

## Scope and method

The harness renders the real PLP Tournament Management pages, Bracket Match route shell, dialogs, controls, and CSS against deterministic local fixtures. Convex calls are replaced by fixture-only query/mutation handlers; the capture script aborts every request outside the local origin. No Clerk credentials, production data, staging data, or remote assets were used. Screenshot evidence proves browser rendering and fixture-driven UI states, not backend persistence, authorization, realtime delivery, or release routing.

Command: `node qa/tournament-v2/capture-visual.mjs`

Viewports: 360×800, 390×844, 768×1024, 1024×768, and 1440×900. The script captured every screen below at every viewport width.

## Captured screens

1. Tournament Management overview
2. Tournament event list
3. Create Event wizard with 32 teams and a derived 160-player quota
4. Registration management
5. Full-quota waiting list
6. Team generation preview
7. Roster review and lock
8. Tournament settings and lifecycle actions
9. Bracket Match overview
10. Round Robin standings
11. Single Elimination bracket
12. Double Elimination bracket
13. Active Grand Final Reset
14. Team roster dialog/bottom sheet
15. Automatic schedule preview
16. Manual match schedule editor
17. Completed event
18. Archived event

Screenshots use `<screen-name>-<width>.png`, for example `team-roster-popup-360.png` and `grand-final-reset-1440.png`.

## Critique and refinements

- Preserved PLP cream, ink, lime/action, typography, real team catalog logos, and existing surface/button tokens.
- Connected Event wizard labels to their controls and made the competition type selector a labeled fieldset. Regression tests cover the accessible names.
- Kept team preview disabled until the server readiness projection reports the exact eligible quota. Registration-closed fixtures now show a closed main quota and a separate waiting list.
- Suppressed “Tandai Ready” until at least two participants are selected, the roster is locked for V2, and Stage 1 is ready. Kept the registration reopen action secondary while registration is closed.
- Reflowed the selected Bracket Match header on narrow screens so “Format & Bracket” stays visible. The bracket itself scrolls horizontally inside its board.
- Replaced participant filters and group reassignment native selects with PLP SoftSelect controls. The roster review scroll helper is secondary to “Setujui & kunci roster.”
- The mobile roster opens as a bottom sheet with logo, all five players, rank/stars, primary/secondary roles, and assigned roles. Automatic schedule controls stack at mobile widths; manual match editing remains readable.
- Added an isolated health-check fixture so the settings screenshot shows a settled state instead of an artificial loading placeholder.

## Results

- **PASS:** 90/90 rendered screens across the five requested widths.
- **PASS:** no document-level horizontal overflow.
- **PASS:** no clipped Bracket Match format action.
- **PASS:** no native `<select>` controls in captured V2 screens.
- **PASS:** no broken images/team logos or browser page errors.
- **PASS:** no requests were attempted outside `127.0.0.1`.
- **NOT VERIFIED:** real Convex persistence, Clerk/session authorization, member realtime synchronization, and browser E2E against an isolated backend.

After splitting the Convex/Router fixture shims into refresh-safe modules, five representative screens were recaptured at 360px and 1440px. All 10 passed; results are in `fixture-refactor-check.json`.
