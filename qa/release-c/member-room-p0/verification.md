# Member room P0 — 2026-12-01

## Proven production failures
Signed-out Chrome direct navigation to /room/squadclash: no .plp-app-shell
or .plp-m-scope ancestor. Both CSS assets load, but scoped member selectors do
not match. Computed h1 font is Instrument Sans instead of PLP Member Display.
Warm reload reproduces with active /sw.js and cached CSS.
Authenticated Ego session has .plp-app-shell and correct computed member styles.
The public /room/squadclash/bracket entry shares the missing parent scope.

Squad capacity says 8 of 8 approved while the legacy individual player array is
empty. The legacy player list unconditionally renders its empty state.
No roster publication or registration data was changed.

## Fix
Route-owned CSS scope works independently of authentication and wraps all room
states. Individual roster waits for registration policy resolution and is
excluded for squad_v1. Existing authoritative capacity and publication-gated
Event Hub remain unchanged.
Direct buttons in column registration panels use auto flex basis; horizontal
action groups retain their existing 180px basis.

## Candidate browser evidence
Isolated actual desktop Chrome, production origin with local built HTML/assets
and read-only production queries (not a deployed production verification):
1440, 1024, 768, 390, 360, 320: scope present, PLP Member Display computed,
zero horizontal overflow, legacy empty state absent, authoritative 8/8 capacity
retained, zero page errors. Screenshots visually inspected at 390.
Physical Android, iOS Safari and WhatsApp WebView not available/not tested.

## Open
Final artifact and production verification, signed-in navigation after deployment,
existing cached-client upgrade, mandatory release gate and Git publication.
