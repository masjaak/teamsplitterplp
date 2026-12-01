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

## Production release and verification
- Source c961683; fix 23b0c0e; pushed canonical branch, no force push.
- Deployment dpl_DUmbVbkmbdhMWVsfAi7kA4XW8E1H READY; aliases include pakloginpak.web.id.
- Official release gate 10/10 PASS, 525 test files / 5144 tests; isolated route smoke 52/52.
- production-upgrade.json: existing old service-worker/cache context, normal reload,
  all six widths correct, no CSS/JS HTTP failures or page errors; no cache cleared.
  Its historical boolean "capacity" probes exact incident text 8/8, so false is
  expected after the live count changed to 7/8 before this deployment.
- production-browsers.json: Chrome desktop and Android emulation cold/warm correct.
  Initial WebKit runs reported third-party errors around navigation; retained in
  production-browsers-first.json and production-browsers.json. A focused run waited
  for query completion before/after reload: production-webkit-diagnostic.json has
  no page errors or failed requests and correct final scope/font/service worker.
- production-authenticated.json: exact measured six widths in existing member
  session; shell/scope preserved, font correct, no legacy empty state, overflow 0.
  Member App /jadwal link navigation also verified. No member secrets exported.
- production-related.json: individual, Mabar and nested squad bracket paths styled;
  individual legacy roster retained, squad unpublished state has no legacy roster.
- Public production screenshots captured at all six widths; 390 visually inspected.
- No backend deployment, schema change, database or registration write in this task.
  This verifies rendering/readback, not an immutable database snapshot during other
  concurrent production operations.

## Remaining limits
No physical Android/iOS device, installed-PWA OS UI, or WhatsApp WebView access.
These remain NOT VERIFIED; browser emulation is not physical-device acceptance.
Open long-running documents need normal navigation/reload to acquire the new bundle;
no forced cache deletion or session reset was introduced.
