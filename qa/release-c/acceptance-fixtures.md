# Release C acceptance runs A and B

**Evidence class: FIXTURE (convex-test). This is NOT authenticated E2E.** No browser, no Clerk
session, no DEV or production deployment was used. Members act through `t.withIdentity`
(synthetic Clerk subject), admins through a test superadmin token. Every step calls the
real Convex mutation or query. File uploads are simulated: the test asks the real mutation
for an upload URL, then stores the blob with `ctx.storage.store` the way the browser upload would.

Source: `convex/acceptance_fixtures.integration.test.ts`.
Run: `npx vitest run convex/acceptance_fixtures.integration.test.ts`.

## Run A: Season 3-style solo event: PASS

`createEvent` (5v5, capacity 8, solo_v2, Round Robin -> Double Elimination, test event)
1. 40 verified members join through `tournamentParticipation.joinTournamentSolo`. An unverified member is refused.
2. `close_registration`.
3. Team Splitter draft: `previewTeamGeneration` (8 teams), one manual swap of two same-role players between team 1 and team 2, admin team names, captain per team, 8 team logos (`generateTeamLogoUploadUrl` plus stored blobs), `saveTeamDraft`, then `publishTeamDraft`.
4. Asserted: `rosterStatus` locked, 8 selected teams with 5 players each, all 40 players rostered exactly once, the swap persisted, and each team's captain, `logoStorageId` and `catalogIdentity.logoSrc` (the storage URL) match. The member sees `assigned` with their team id. `getPublic` lists the admin team names.
5. Competition: RR with one balanced group of 8 (28 matches) is applied (re-apply is idempotent), then `mark_ready`, `publishStage` and `start`. Every match is played through `updateMatchResult`. Then `confirmAdvancement` (top 4) and the DE stage is applied, published, started with `startStage` and played to completion.
6. Asserted: tournament `completed`, the champion is one of the 4 qualifiers and wins the last grand-final match. The member's `getPublishedBracketForRoom` matches equal the admin `getAdmin` matches field for field. `roomTournamentSummary.getForRoom` reports `completed` / `team` / `solo_v2`.

## Run B: Squad Clash preset: PASS

`createEvent` (5v5, squad_v1, capacity 8, up to 2 substitutes, `group_to_single`, BO1 / BO3 / BO5, test event)
1. 9 PICs: each gets an upload URL (`tournamentSquads.generateLogoUploadUrl`), then submits 5 main players, 1 substitute and a logo.
2. Squad 1: main player 4 rejects the invitation, so finalize is refused. The PIC replaces them through a resubmit. The replacement accepts, and the removed member can no longer accept. Squads 2-9: all invitees accept. All 9 finalize to `pending`.
3. Admin rejects squad 9 with a reason and approves 8. `listAdmin.approvedCount` is 8. The replacement member's `getMine` shows the approved squad with 5 main players and 1 substitute. The removed member sees no squad.
4. `close_registration`, leaving 8 selected participants with avatars.
5. Group stage: 2 x 4, 12 BO1 matches, all finished. Advancement gives crossover BO3 semifinals (A1-B2, B1-A2) and a BO5 final. Tournament `completed`, and the final winner is the champion.
6. Member reads: the bracket for a member matches the admin records (15 matches), the 8 squad names are visible, the summary shows `completed` / `squad_v1`, and the member's `getMine` shows their approved squad.
7. Cleanup: `trashEvent`, then `previewEventPurge` (9 squads, 15 matches), then `purgeEvent`. A scan of every schema table finds zero rows that reference the room, the tournament or any squad id. By design (`event_purge_handlers.ts`), the purge keeps audit logs, member profiles and storage objects. The test asserts that the audit trail and member profiles survive.

## Defects found (failing tests fixed, regression tests now plain `it`, not fixed)

1. **Member team name ignores the admin-published name.**
   - Where: `convex/tournamentParticipationHelpers.ts` (team projection, `teamName: catalogIdentity?.name ?? team.displayName`) and `convex/tournamentParticipation.ts` `listMyActiveTournamentParticipations` (`identity?.name ?? team.displayName`).
   - Expected: after `saveTeamDraft`/`publishTeamDraft` names a team "Admin Team 2", `getMyTournamentParticipation` and `listMyActiveTournamentParticipations` return `team.teamName === "Admin Team 2"`, the same name the public bracket shows.
   - Actual: the member gets the catalog identity name (e.g. "Cicilan Savage").
2. **A waitlisted solo registrant blocks the bracket.**
   - Where: `convex/tournament_lifecycle_helpers.ts` `resolveTeamReadiness` feeds every room player (from `listRoomPlayers`) into `resolveTournamentTeamReadiness` (`convex/tournament_management_participants.ts`). Its eligibility check excludes only `Batal`/`No-show`/`Cadangan`, not the solo_v2 waitlist (`status: "Waitlist"`, `tournamentRegistrationState: "waitlist"`, `isValid: true`).
   - Expected: with the roster locked through `publishTeamDraft`, `applyStage` succeeds and the waitlisted player is ignored.
   - Actual: `applyStage` throws `1 peserta eligible belum memiliki team.` As a result, any 5v5 solo event with at least one waitlisted registrant cannot generate its bracket.
