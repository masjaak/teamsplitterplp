# Tournament V2 final local visual acceptance

**Date:** 2026-10-14
**Mode:** actual PLP routes and components with the isolated local fixture provider
**Coverage:** 18 screens at 360, 390, 768, 1024, and 1440 pixels (90 captures)

## Result

PASS — 90/90 final captures passed after four isolated browser navigations timed out on the first matrix run and passed on immediate screen/viewport retries. Final metrics report zero browser/runtime errors, blocked external origins, horizontal overflow, native selects, broken images, or clipped format actions.

The fixture Vite server used for the first attempt had been running for more than 16 hours and caused sporadic 10-second local navigation timeouts. Restarting it resolved the issue. No remote endpoint was contacted by this visual harness.

The archived-event readiness fixture now matches its 4-team, 5-player-per-team data: the screen displays team size 5 and complete teams 4/4. The 360px and 1440px renders were inspected directly. The archive state also shows its restore action, event history guidance, locked roster, and completed bracket status without clipped controls.

## Critique and refinements

- The 360px overview had an implicit narrow grid column and raw ISO date text. Readiness stays in the wide grid; event and deadline values use the existing WIB formatter.
- The admin header now changes to the desktop toolbar at `xl`; compact controls remain on smaller viewports.
- Round Robin standings use a readable mobile card list with rank, participant, group, played, wins, losses, points, and difference. Tablet/desktop keep the complete table.
- Team readiness fixture data now includes the required team size, expected team count, roster totals, duplicate counts, and roster fingerprint. This corrects the QA provider; it does not change production UI logic.
- Event creation, participant/waitlist, balancing, roster review, RR/SE/DE/GF Reset, roster popup, and scheduling layouts remain covered at all five widths.

## Evidence

- Screenshots: `qa/tournament-v2/evidence/critique/final-local-acceptance/`
- Consolidated metrics: `qa/tournament-v2/evidence/critique/final-local-acceptance/final-local-acceptance-visual-metrics.json`
- Full capture and retry metrics: `qa/tournament-v2/evidence/visual-qa/`

These renders validate UI layout and browser runtime with local fixtures. They do not prove Convex persistence, Clerk authorization, or realtime behavior; those are evidenced separately in the backend E2E section of the QA ledger.
