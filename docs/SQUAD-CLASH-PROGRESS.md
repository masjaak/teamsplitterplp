# Squad Clash / Admin redesign — progress (started 2026-11-29)

Baseline: `production/plp-canonical` @ `b232890` (clean), prod `dpl_BgHsjsEUUrKqBPAK5NcLMjgj7zEt`, PROD runtime v9.

## Discovery findings (verified in source)

The tournament engine already had almost all of Group Stage + Playoffs:
`group_to_single` preset (2 groups, per-group Top 2), Round Robin per group, head-to-head
tie-break with blocked advancement + admin manual qualifier pick (`confirmAdvancement`,
audited), revision/stale guards, stage locks, BO score validation (winner must reach
ceil(BO/2), no draws), `finalBestOf` on the last elimination match, correction plans.

Gaps found and status:

| ID | Gap | Status |
|----|-----|--------|
| PLP-TOURNAMENT-GROUP-PLAYOFF-1 | createEvent could not pick `group_to_single`; group and playoff shared one BO | DONE: `playoffBestOf` arg (default = bestOf, so old events unchanged; fingerprint unchanged when omitted) |
| PLP-TOURNAMENT-GROUP-PLAYOFF-2 | **Bug:** qualifier-fed single elimination paired neighbours → semis A1–B1 / A2–B2 | DONE: stages sourced from a previous stage are seated in standard seed order (1v4, 2v3) → A1–B2, B1–A2. First-stage manual seeding unchanged |
| PLP-TOURNAMENT-GROUP-PLAYOFF-3 | Admin create form | DONE: format option, "Best of playoff" field, Squad Clash preset card, review summary |
| PLP-SQUAD-REGISTRATION | Captain-led squad registration (name, own logo upload to R2, member-ID roster, consent) | NOT STARTED — needs new tables/runtime functions + Supabase migration, and owner decisions (below). Existing team form is anonymous free text; `solo_v2` events accept only individual member registration and admins generate teams |
| PLP-ADMIN-REDESIGN | `PLP-Admin-Dashboard-V01.1.pen` (193 frames, design-only, never implemented) | NOT STARTED |
| PLP-MEDIA-SYNC / PLP-ADMIN-OPTIMIZATION | | NOT STARTED |
| Format tab (existing events) | separate playoff BO when editing format later | NOT DONE — set it at creation |

Tests: `convex/tournament_format_simulation.test.ts` "plays Squad Clash…" (12 BO1 group matches,
no cross-group, unique pairs, 4 qualifiers, crossover BO3 semis, BO5 final, champion) and BO3
invalid-score rejection; `tournament_event.integration.test.ts` Squad Clash shape + invalid BO.
Full suite 4697/4697 + typecheck + architecture contract.

Not verified: browser/visual check of the form (no admin session), DEV runtime deploy.
Release needs: rebuild + deploy `plp-runtime` (DEV first) because the function code changed.

## Owner decisions needed for squad registration
1. Roster: 5 players + how many substitutes? Must every player be a verified PLP member?
2. Consent: may a captain add members directly, or must each member accept an invite?
3. Approval: auto-approve up to 8 squads, or admin review?
