# Tournament V2 — Scrubbed Production Compatibility Manifest

**Read-only inventory date:** 2026-10-10

**Production Convex target:** `mellow-ermine-742`

**Inventory status:** Complete for the bounded table sets and known event rows below. No production writes were made. No member names, member IDs, player IDs, contact fields, profile values, rank values or embedded roster contents were returned or stored.

## Method and scope

All queries selected `mellow-ermine-742` explicitly and used indexes or fixed caps. The inventory enumerated all room rows (6), canonical tournament rows (11), legacy bracket rows (1), player registration aggregates for those six rooms, room competitive-selection and generation aggregates, tournament response rows, bracket matches by room code, canonical participant/stage/match aggregates, and both player history tables. The only canonical match query that reached an initial 500-row cap was followed by a bounded 3,000-row query, which returned an exact count of 2,079. All reported sets were complete under their caps.

## Room and registration source map

| Room code / record | Room ID | Status / capacity | Registration source and aggregate | Related records |
|---|---|---|---|---|
| `afterbedtimemabar` (source code maps to S1 / Turnamen 1) | `jd7adskyewkq10xemnpnn6et6h87e144` | Finished / 50 | 50 `players`; 38 Ready, 11 Tentative, 1 Batal; 49 rows have mutable `teamName`, 10 distinct names; no profile linkage or rank-star snapshots. | No canonical tournament, legacy bracket/matches, or direct tournament/match history rows found. |
| `pakloginpakseason2` | `jd76hpsa78rdt2gqpmd85t6g71885j85` | Archived / 80 | 20 `players`; 19 Ready, 1 Cadangan; 20 mutable `teamName` values across 13 distinct names; no profile linkage or rank-star snapshots. | One finished legacy Double Elimination bracket, below. No canonical tournament or direct history rows. |
| `tn6uxn` (PLP Tourney Season 3) | `jd7d9dywd8yn5fwaqchpvqvgy18bj79r` | Finished / 160 | 160 valid `players`; 157 solo, 2 party, 1 mode unset; 122 have rank stars, 10 lack secondary role. All 160 are profile-linked. | 6 canonical tournaments; 160 competitive-selection rows (`Selected`); 22 room team-generation rows (one active, all 32-team/5-player except older one- and two-team runs); zero tournament RSVP responses. |
| `turney17agus` (TURNAMEN 17 AGUSTUS) | `jd75da1q7qzw5ard9f33nv0w598bgma4` | Finished / 64 | 64 valid solo `players`, all profile-linked; 49 have rank stars, 4 lack secondary role; no mutable team names. | 4 canonical tournaments; no legacy bracket, room competitive-selection/generation, or RSVP rows. |
| `player-cadangan` | `jd7cw91vgsy5rwdpchst0c2nzd8c97nt` | Archived / 64 | 68 `players`; 64 Ready and 4 Batal; all solo, all profile-linked; 52 have rank stars, 5 lack secondary role. | 1 draft canonical tournament with zero entrants; no room selection/generation, legacy bracket or RSVP rows. |
| `2dogru` (archived rematch/Mabar) | `jd7c6rwzhsqfsta1dwdrtywgc58b8kv9` | Archived / 35 | 35 valid `players`; 34 solo and 1 party; 15 assigned to three mutable labels (`Team A/B/C`). | No canonical tournament, legacy bracket, or RSVP rows. 35 competitive selections (15 Selected, 20 competitive-selection Waitlist) and one active three-team room generation. This is **not classified** as the historical Friendly Match. |

These are all six production `rooms` rows in the queried deployment. `roomCompetitiveSelections.selectionStatus = Waitlist` is a role-selection state in `2dogru`; it is not a tournament registration waitlist or promotion workflow.

## Canonical tournament records

Eleven tournament rows attach to only three rooms. This disproves a one-tournament-per-room assumption; do not merge or delete the records based on shared room/name.

| Tournament ID | Room | Mode / format / status | Entrants, stages and matches |
|---|---|---|---|
| `s574sgdc7z70j2q9g8z7j8b54d8d3q25` | `tn6uxn` | Team, RR→Single, draft | 32 selected teams; each has 5 roster player IDs and a catalog identity; no role snapshots. Two configured stages, 0 matches. |
| `s57fxpz87ytbpjr63krcd4zm118cynyf` | `tn6uxn` | Team, RR→Single, draft | Same 32-team/5-player roster shape and 32 catalog identity snapshots; no role snapshots. Two configured stages, 0 matches. |
| `s579hzrnew4jqxcvqe0kryp11x8c9n7t` | `tn6uxn` | Team, RR→Single, archived | 32 selected teams but no catalog identities or roster player IDs. Two configured stages, 0 matches. |
| `s574x8tfp4w75dyfe674db4hqh8c92j5` | `tn6uxn` | Team, RR→Single, archived | 32 team rows with no catalog identity, roster IDs or role snapshots. Group Stage is published; Single Elimination is configured. 496 matches are `scheduled`, with no `scheduledAt` or results. |
| `s570b0gf083n05w9xn9z1x5fzx8bx1pd` | `tn6uxn` | Team, RR→Single, archived | 0 participants; two configured stages; 0 matches. |
| `s57ed4myqa0g984njr15n6my4n8bnyh6` | `tn6uxn` (`PLP Dummy`) | Team, RR→Double, archived | 0 participants; Round Robin and Double Elimination configured; 0 matches. |
| `s57fystns4d9mvcnr5ttm5vp998cj8a2` | `player-cadangan` | Team, RR→Single, draft | 0 participants; two configured stages; 0 matches. |
| `s5738f3prkp5yys9s5v5f8kntx8bjfa8` | `turney17agus` | Individual, Single Elimination, completed | 64 selected player entrants; one completed stage; 63 finished matches with winner results; no match schedule timestamps. |
| `s579bd7bw4d73xgm1vdey6w91h8bgm7x` | `turney17agus` | Individual, RR→Single, archived | 64 selected player entrants; both stages published; 2,016 Round Robin + 63 Single Elimination = 2,079 matches, all `scheduled`, no results and no `scheduledAt`. |
| `s5788arbaxpn9mptwke47h9xex8bg6fg` | `turney17agus` | Individual, RR→Double, archived | 0 participants; two configured stages; 0 matches. |
| `s57afqj7wgma23zgce50njb6798bky5f` | `turney17agus` | Team, custom, archived | 0 participants; one configured Round Robin stage; 0 matches. |

The first two Season 3 records snapshot 32 distinct PLP catalog identities each (the same identity set) and five roster IDs per team, but neither stores `rosterRoleAssignments`. The archived 32-team published-RR record has no roster IDs or catalog identities and has 496 unscheduled matches; preserve it as-is. One archived Round Robin → Double Elimination record has no matches, so production has no canonical DE final graph to update.

## Legacy bracket and match graph

| Bracket ID | Room | Format/status | Match inventory |
|---|---|---|---|
| `jn775q249s41tzthcm3qh2pjt1887pvy` | `pakloginpakseason2` | Double Elimination / Finished; 16 teams, 16 slots | 30 matches: 15 Winner Bracket, 14 Lower Bracket, 1 Grand Final. All 30 are Finished with winner and loser recorded; 29 winner links and 15 loser links. All have legacy `matchTime`; the terminal GF match ID is `jh74a8jkjkw34327edhfr2akqs886txk`. No reset match exists. |

No other legacy bracket or `bracketMatches` row was found for the six room codes. Season 1 has player/team assignment rows but no bracket graph in this deployment; do not fabricate a replacement graph from the seed fixture.

## Historical classification and open identity mapping

- **Season 1 / Turnamen 1:** Production room and players confirmed; graph/history records absent. Local history code maps `afterbedtimemabar` to Turnamen 1, but the exact result-bearing historical representation remains unknown.
- **Season 2:** Production room and complete legacy DE graph confirmed; preserve the 30 match records, recorded outcomes and per-match time labels unchanged.
- **1vs1 Tournament:** No record with that exact title was found. Individual-mode events exist under `turney17agus`: one completed 64-player SE and one archived 64-player RR→SE with 2,079 unresolved matches. A competition owner must identify whether either is the referenced historical 1vs1 event.
- **Friendly Match:** No exact title or `Friendly Match List` bracket exists in the enumerated records. `2dogru` remains an archived rematch room, not a verified alias.
- **Other events:** The full room/tournament/bracket inventory is above. The six linked Season 3 records and four 17 Agustus records are distinct canonical tournament IDs even when names/rooms repeat.

Both `playerTournamentHistory` and `playerMatchHistory` contain zero rows; `tournamentResponses` contains zero rows for these six rooms. This snapshot does not prove the public history UI or current canonical history projection is empty, only that these direct history tables have no records.

Source-based display routes to preserve include `/room/$roomCode`, `/tournament/$tournamentId`, `/history`, `/admin/bracket/$roomCode`, and `/admin/bracket-match`. These routes were not runtime-smoked during inventory.

## Staging and release boundary

The explicit staging Convex target `hardy-panther-832` is reachable. Its table list differs from production (for example, production-only Hermes tables are absent), and all six production room codes returned zero staging rows. This verifies the staging database is separate and contains no copies of the enumerated production rooms.

Full-stack staging isolation is **NOT VERIFIED**: the Vercel environment metadata read returned 403 for scope `masjaaks-projects`; local `vercel` CLI is unavailable; the feature branch has no `.vercel` link; current repository docs scope Preview-to-staging values to branch `staging`. Do not deploy a feature-branch preview or run a Convex deploy until its exact Vercel/Clerk/Convex environment is confirmed. The latest live production Vercel deployment SHA is also unverified.

**Data-safety rule:** This manifest is evidence only. It authorizes no migration, backfill, merge, deletion, result correction, production deployment or staging deployment.

## Final local acceptance review — 2026-10-14

No production query or live inventory refresh was performed for the final acceptance review. The entries above remain a historical, bounded snapshot from 2026-10-10; current live inventory evidence is **NOT VERIFIED** in this review. Preserve all historical read paths. Season 1 still lacks a result-bearing graph in the snapshot, Season 2's legacy DE graph remains preserved, the historical 1vs1 mapping remains ambiguous, and Friendly Match ownership remains unverified. Do not classify `2dogru` as Friendly Match without an owner-confirmed mapping.
