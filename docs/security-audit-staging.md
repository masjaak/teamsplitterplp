# Security Audit — Staging

Audit date: 2026-06-22  
Branch: `staging`  
Repository: `/Users/masjak/Documents/teamsplitterplp`

## Scope

Reviewed user and admin security posture across:

- `src/routes/*`
- `src/components/*`
- `src/lib/*`
- `convex/*`
- `vercel.json`
- `package.json`
- `.env.example`
- `docs/*`
- `scripts/*`

No production deployment was performed. No secrets were printed or copied into this report.

## Executive Summary

The staging app has a reasonably strong admin model: admin UI routes use a dedicated admin login gate, and admin Convex mutations/queries generally validate an opaque `adminToken` server-side through `requireAdmin`. Member database admin views, imports, exports, duplicate resolution, backup exports, Sheets exports, portal toggle, room management, bracket management, announcement blasts, upload URL generation, and admin push reports are server-gated.

The most important remaining risk is member-side identity enforcement. Many member mutations now flow through `resolveClerkUserId`, which correctly prefers `ctx.auth.getUserIdentity()` when Convex receives Clerk identity. However, several read queries and at least one push action still accept `clerkUserId` directly and can read or act as another user if Convex auth identity is unavailable or not checked in that function. This is mostly a profile/privacy and self-action integrity issue, not an admin takeover issue.

The public member directory is safe by shape for the critical database fields: it does not return phone, email, raw import rows, audit logs, or notes. Public map routes expose aggregate member distribution only. Admin CSV/backup surfaces are admin-gated.

Portal open/close is backed by canonical Convex `mabarSettings`, and the global gate now holds user-facing routes while loading. Backend room/team submission also rejects while portal maintenance is active.

## Risk Rating Legend

- Critical: direct admin compromise, secret exposure, or broad private-data exfiltration.
- High: unauthorized mutation or sensitive data exposure with meaningful user impact.
- Medium: privacy/integrity issue that requires hardening but is bounded.
- Low: defense-in-depth, documentation, or operational hardening.
- Info: current behavior worth documenting.

## Findings

### Finding 1

- Severity: High
- Area: User authentication and data ownership
- File(s): `convex/profiles.ts`, `convex/tournamentParticipation.ts`, `convex/attendance.ts`, `convex/tournamentResponses.ts`, `convex/push.ts`, `convex/authz.ts`
- Current behavior: Sensitive member writes generally call `resolveClerkUserId`, but multiple member read queries still accept `clerkUserId` directly (`profiles.getMyProfile`, `push.getMySubscriptions`, `attendance.getMyAttendance`, `tournamentResponses.getMyResponse`, `tournamentParticipation.getMyTournamentParticipation`, `tournamentParticipation.listMemberPickerOptions`). `pushActions.sendPushToSelf` also accepts `clerkUserId` without validating the caller identity.
- Risk: If server-side Clerk identity is missing or a query does not compare against it, a caller can request another user's profile/attendance/response/subscription metadata or trigger a self-test push to another user's subscriptions.
- Recommendation: Add a query/action-safe identity helper and use it on every "my" read/action. For queries, compare `ctx.auth.getUserIdentity()?.subject` to the requested `clerkUserId` and reject mismatch/missing where signed-in access is intended. For actions, validate through an internal query that checks server identity or redesign the action to derive the user from auth.
- Safe fix now? No. It is security-related, but touches many member reads/actions and needs focused regression tests for authenticated, unauthenticated, and mismatch states.

### Finding 2

- Severity: Medium
- Area: Public/member data exposure
- File(s): `convex/tournamentParticipation.ts`
- Current behavior: `listMemberPickerOptions` collects all profiles and returns `_id`, `clerkUserId`, `whatsappName`, `ingameNickname`, `avatar`, `mainRole`, `currentRank`, and join status. It only requires a client-supplied `clerkUserId`.
- Risk: This exposes the profile roster, including WhatsApp display names and Clerk IDs, to any caller who can invoke the query. It does not expose email/phone from the member database, but it is broader than the `/members` safe directory shape.
- Recommendation: Require server-authenticated Clerk identity for the query, remove `clerkUserId` from the returned rows unless the frontend strictly needs it, and consider returning only display-safe fields for teammate picking.
- Safe fix now? No. Needs a UI compatibility pass because teammate selection may depend on profile IDs and join status.

### Finding 3

- Severity: Medium
- Area: Push notification safety
- File(s): `convex/pushActions.ts`, `convex/push.ts`
- Current behavior: Admin broadcast/test actions validate admin tokens. Member subscription writes use `resolveClerkUserId`. `sendPushToSelf` does not validate that the caller owns the supplied `clerkUserId`, and `getMySubscriptions` returns endpoint/device metadata based only on the supplied `clerkUserId`.
- Risk: A caller could enumerate active subscription endpoints for another known Clerk ID through `getMySubscriptions` or trigger a notification to that user through `sendPushToSelf`. The private push keys (`p256dh`, `auth`) stay internal.
- Recommendation: Gate `getMySubscriptions` and `sendPushToSelf` by server identity. Keep admin test/broadcast behavior admin-token gated.
- Safe fix now? No. Action auth requires a focused test and possibly internal helper changes.

### Finding 4

- Severity: Low
- Area: File upload/import security
- File(s): `convex/memberDatabase.ts`, `convex/rooms.ts`, `convex/community.ts`, `convex/push.ts`, `src/routes/admin_.database-member.tsx`, `src/routes/admin.tsx`
- Current behavior: Upload URL generation is admin-gated. The browser uploads bytes directly to Convex storage. The server links returned storage IDs after admin checks. File type/size validation is mostly client-side in route/service code.
- Risk: A compromised admin session can upload unexpected or oversized content until Convex/storage limits apply. Non-admin callers cannot mint upload URLs through the reviewed functions.
- Recommendation: Add server-side metadata validation where feasible after upload linking, and keep client compression/type checks as UX only.
- Safe fix now? No. Convex storage metadata checks should be designed per upload flow.

### Finding 5

- Severity: Low
- Area: Admin account lifecycle
- File(s): `convex/auth.ts`, `src/components/admin/AdminLoginGate.tsx`, `src/routes/admin.tsx`
- Current behavior: `masjak` is the canonical active Superadmin; Admin provisioning uses Superadmin-generated one-time invitation PINs with selected capabilities, while login remains username/password.
- Risk: Not a bypass, but it creates confusing UX and encourages repeated attempts against a disabled path.
- Recommendation: Keep Admin login on username/password and keep invite codes hashed, expiring, and one-time.
- Safe fix now? Yes. Completed: the bootstrap flow and shared-PIN registration paths are removed.

### Finding 6

- Severity: Info
- Area: Documentation drift
- File(s): `convex/authz.ts`, `convex/auth.config.ts`, `src/routes/__root.tsx`
- Current behavior: `authz.ts` comments say Clerk/Convex JWT is not configured and the client uses plain ConvexProvider, but the app now has `convex/auth.config.ts` and uses `ConvexProviderWithClerk`.
- Risk: Documentation drift can cause future maintainers to underestimate current server identity support or preserve legacy client-trust patterns.
- Recommendation: Update comments after identity hardening so the documented state matches staging reality.
- Safe fix now? Yes, but not necessary for runtime security and not changed in this audit.

## Route Access Matrix

| Route                       |                 Public | Signed-in | Completed Profile | Admin | Portal Gate | Notes                                                                                  |
| --------------------------- | ---------------------: | --------: | ----------------: | ----: | ----------: | -------------------------------------------------------------------------------------- |
| `/`                         |                    Yes |  Optional |                No |    No |         Yes | Signed-out marketing/auth entry; signed-in member home.                                |
| `/about`                    |                    Yes |  Optional |                No |    No |         Yes | Public marketing route under global portal gate.                                       |
| `/faq`                      |                    Yes |  Optional |                No |    No |         Yes | Public marketing route under global portal gate.                                       |
| `/turnamen`                 |                    Yes |  Optional |                No |    No |         Yes | Public tournament list via `publicContent.publicTournamentList`.                       |
| `/map`                      |                    Yes |  Optional |                No |    No |         Yes | Public-safe aggregate member map; no PII.                                              |
| `/distribution-map`         | Signed-in by root gate |       Yes |               Yes |    No |         Yes | Reads distribution snapshots; not listed as public marketing.                          |
| `/members`                  |                     No |       Yes |               Yes |    No |         Yes | Uses safe member rows; no email/phone/rawRow.                                          |
| `/profile`                  |                     No |       Yes |               Yes |    No |         Yes | Shows current Clerk account email from Clerk and own profile/link data.                |
| `/complete-profile`         |                     No |       Yes |                No |    No |         Yes | Allowed for signed-in users missing profile.                                           |
| `/history`                  |                     No |       Yes |               Yes |    No |         Yes | Member shell route.                                                                    |
| `/jadwal`                   |                     No |       Yes |               Yes |    No |         Yes | Member shell route.                                                                    |
| `/room/:roomCode`           |                    Yes |  Optional |                No |    No |         Yes | Public registration route; backend rejects submissions during portal maintenance.      |
| `/room/:roomCode/bracket`   | Signed-in by root gate |       Yes |               Yes |    No |         Yes | Public/read-only intent in comments, but not whitelisted as signed-out public in root. |
| `/team/:roomCode/:teamSlug` | Signed-in by root gate |       Yes |               Yes |    No |         Yes | Team share route is not in signed-out public marketing allowlist.                      |
| `/sign-in`                  |                    Yes |        No |                No |    No |      Bypass | Clerk sign-in; signed-in completed users redirect home.                                |
| `/sign-up`                  |                    Yes |        No |                No |    No |      Bypass | Clerk sign-up; OAuth callback handled by Clerk UI.                                     |
| `/admin`                    |      Yes to login gate |        No |                No |   Yes |      Bypass | Admin session/token gate, separate from Clerk.                                         |
| `/admin/*`                  |      Yes to login gate |        No |                No |   Yes |      Bypass | Subroutes use `AdminLoginGate` or `getAdminToken` gate and admin Convex functions.     |

## Convex Function Access Matrix

| Function                                                                                                                                             | Type                           | Intended Access                            | Server-side Check                                                           | Risk                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------ | --------------------------------------------------------------------------- | -------------------------------------------------------- |
| `auth.createAdminInvite`                                                                                                                             | action                         | Active Superadmin only                     | `requireSuperadmin` via internal auth guard                                 | Low                                                      |
| `auth.registerAdminWithInvite`                                                                                                                       | action                         | Invitation holder                          | Atomic active/unexpired invite validation                                   | Low                                                      |
| `auth.listAdminInvites` / `auth.revokeAdminInvite`                                                                                                   | query/mutation                 | Active Superadmin only                     | `requireSuperadmin`                                                         | Low                                                      |
| `auth.loginAdmin`                                                                                                                                    | action                         | Admin credentials                          | Password hash + rate limit                                                  | Low                                                      |
| `auth.revokeAdminSession`                                                                                                                            | mutation                       | Holder of token                            | Deletes matching token only                                                 | Low                                                      |
| `auth.getCurrentAdmin/listAdmins/deleteAdmin`                                                                                                        | query/mutation                 | Admin only                                 | `requireAdmin` except current-admin null-safe validation                    | Low                                                      |
| `settings.getSettings`                                                                                                                               | query                          | Public                                     | None                                                                        | Low; public operational setting                          |
| `settings.ensureDefaultSettings`                                                                                                                     | mutation                       | Public first-boot init                     | None                                                                        | Low; creates default row if absent                       |
| `settings.saveSettings/openRegistration/closeRegistration/setPortalStatus`                                                                           | mutation                       | Admin only                                 | `requireAdmin`                                                              | Low                                                      |
| `rooms.listRooms/listRoomsWithCounts/getActiveRooms/getLatestActiveRoom/getRoomByCode`                                                               | query                          | Public/read                                | None                                                                        | Medium if archived room metadata should be private       |
| `rooms.create/update/open/close/archive/finish/delete/deleteRoomWithCascade`                                                                         | mutation                       | Admin only                                 | `requireAdmin`                                                              | Low                                                      |
| `rooms.generateRoomOgUploadUrl/setRoomOgImage/clearRoomOgImage/setRoomWinnerPhoto/clearRoomWinnerPhoto`                                              | mutation                       | Admin only                                 | `requireAdmin`                                                              | Low                                                      |
| `players.listPlayers/listPlayersByRoom/getValidPlayerCount*`                                                                                         | query                          | Public/read/admin UI                       | None                                                                        | Medium; player names/nicknames public by room            |
| `players.submitPlayer/submitPlayerToRoom/submitTeamToRoom`                                                                                           | mutation                       | Public registration                        | Validation + portal maintenance for room/team routes                        | Low/Medium spam risk                                     |
| `players.update/delete/markPlayerValid/promote/substitute/assign/clear/move/removeTeam/renameTeam`                                                   | mutation                       | Admin only                                 | `requireAdmin`                                                              | Low                                                      |
| `profiles.getMyProfile/checkNicknameAvailable`                                                                                                       | query                          | Signed-in/current user or availability     | Client-supplied identity for `getMyProfile`                                 | High for ownership hardening                             |
| `profiles.createProfile/updateProfile`                                                                                                               | mutation                       | Profile owner                              | `resolveClerkUserId` + owner lookup                                         | Medium until all envs have Clerk JWT                     |
| `memberDatabase.*`                                                                                                                                   | query/mutation                 | Admin only import/table/stats              | `requireAdmin`                                                              | Low                                                      |
| `memberDatabaseAdmin.*`                                                                                                                              | query/mutation                 | Admin only detail/export/edit/claims/audit | `requireAdmin`                                                              | Low                                                      |
| `memberDirectory.getMemberDistributionFromDatabase`                                                                                                  | query                          | Public aggregate                           | Safe aggregate shape                                                        | Low                                                      |
| `memberDirectory.searchSafeMemberDatabaseRows`                                                                                                       | query                          | Signed-in member directory                 | Safe projection, no auth check                                              | Low/Medium; no phone/email/rawRow                        |
| `memberDirectory.adminSearchMemberDatabaseForAssignment`                                                                                             | query                          | Admin only                                 | `requireAdmin`                                                              | Low                                                      |
| `memberLink.getMyMemberLinkStatus`                                                                                                                   | query                          | Signed-in current user                     | Client-supplied identity; safe projection                                   | Medium                                                   |
| `memberLink.linkMyMemberRow/requestMemberClaim`                                                                                                      | mutation                       | Profile owner                              | `resolveClerkUserId`, ownership/status guards                               | Medium until JWT enforced                                |
| `memberLink.listPendingMemberClaims/reviewMemberClaim`                                                                                               | query/mutation                 | Admin only                                 | `requireAdmin`                                                              | Low                                                      |
| `push.getVapidPublicKey/listLatestAnnouncements`                                                                                                     | query                          | Public                                     | Public key/public announcements only                                        | Low                                                      |
| `push.getMySubscriptions`                                                                                                                            | query                          | Subscription owner                         | Client-supplied identity                                                    | Medium                                                   |
| `push.subscribePush/unsubscribePush`                                                                                                                 | mutation                       | Subscription owner                         | `resolveClerkUserId`, endpoint ownership on delete                          | Medium until JWT enforced                                |
| `push.listAllSubscriptions/getPushDebugStatus/getAnnouncementAudienceStats/listAnnouncementHistory/listDeliveriesForAnnouncement/deleteAnnouncement` | query/mutation                 | Admin only                                 | `requireAdmin`                                                              | Low                                                      |
| `push.generateAnnouncementImageUploadUrl/getAnnouncementImageUrl`                                                                                    | mutation/query                 | Admin only                                 | `requireAdmin`                                                              | Low                                                      |
| `pushActions.sendPushToSelf`                                                                                                                         | action                         | Current user                               | Client-supplied identity only                                               | Medium                                                   |
| `pushActions.sendAdminTestPushToSelf/sendPushToAllMembers`                                                                                           | action                         | Admin only                                 | Internal `requireAdmin` validation                                          | Low                                                      |
| `backups.*`                                                                                                                                          | query/mutation                 | Admin only                                 | `requireAdmin`, safe export shaping                                         | Low                                                      |
| `sheetsBackup.*` and `sheetsBackupActions.exportBackupToGoogleSheets`                                                                                | query/mutation/action          | Admin only                                 | `requireAdmin` via export queries/mutations                                 | Low                                                      |
| `brackets.get*/list*`                                                                                                                                | query                          | Public/read                                | None                                                                        | Low; bracket info public by design                       |
| `brackets.create/reset/update/resetMatch/setTimes/setMvp/swap/createTournament/assign/autoAssign/start`                                              | mutation                       | Admin only                                 | `requireAdmin`                                                              | Low                                                      |
| `attendance.getMyAttendance`                                                                                                                         | query                          | Current user                               | Client-supplied identity                                                    | Medium                                                   |
| `attendance.getRoomAttendance/summarizeAttendance`                                                                                                   | query                          | Public/admin read                          | None                                                                        | Medium; attendance roster visibility                     |
| `attendance.selfCheckIn`                                                                                                                             | mutation                       | Current user                               | `resolveClerkUserId`                                                        | Medium until JWT enforced                                |
| `attendance.adminMarkAttendance/clearAttendance`                                                                                                     | mutation                       | Admin only                                 | `requireAdmin`                                                              | Low                                                      |
| `tournamentResponses.getMyResponse`                                                                                                                  | query                          | Current user                               | Client-supplied identity                                                    | Medium                                                   |
| `tournamentResponses.summarizeResponses/listResponsesForRoom`                                                                                        | query                          | Public/read                                | Safe joined profile fields                                                  | Low/Medium                                               |
| `tournamentResponses.setMyResponse/clearMyResponse`                                                                                                  | mutation                       | Current user                               | `resolveClerkUserId`                                                        | Medium until JWT enforced                                |
| `tournamentParticipation.getMyTournamentParticipation/listMemberPickerOptions`                                                                       | query                          | Current user/member picker                 | Client-supplied identity                                                    | High/Medium                                              |
| `tournamentParticipation.joinSolo/joinWithParty/leaveTournament`                                                                                     | mutation                       | Current user                               | `resolveClerkUserId`                                                        | Medium until JWT enforced                                |
| `distributionSnapshots.getActive/listAll`                                                                                                            | query                          | Public/read dashboard                      | None                                                                        | Low/Medium; `listAll` returns snapshot metadata and data |
| `distributionSnapshots.publish/archive/setActive/remove`                                                                                             | mutation                       | Admin only                                 | `requireAdmin`                                                              | Low                                                      |
| `community.getCommunitySettings`                                                                                                                     | query                          | Public                                     | Public community settings                                                   | Low                                                      |
| `community.upsert/generateUploadUrl/setHero/clearHero/setChampion/clearChampion`                                                                     | mutation                       | Admin only                                 | `requireAdmin`                                                              | Low                                                      |
| `communityStats.getLiveCommunityStats`                                                                                                               | query                          | Public aggregate                           | Safe aggregate                                                              | Low                                                      |
| `communityStats.getAdminDashboardStats`                                                                                                              | query                          | Admin dashboard                            | Requires `adminToken`/`requireAdmin`                                        | Low                                                      |
| `auditLogs.createAuditLog/listAuditLogsByRoom`                                                                                                       | mutation/query                 | Admin/session operational                  | Admin token required in route usage; verify per function before new callers | Low/Medium                                               |
| `player_badges.list*`                                                                                                                                | query                          | Public/read profile badges                 | Safe badge metadata                                                         | Low                                                      |
| `player_badges.add/remove/autoAwardChampionBadges`                                                                                                   | mutation                       | Admin only                                 | `requireAdmin`                                                              | Low                                                      |
| `teams.getTeamCatalogSettings`                                                                                                                       | query                          | Public/read                                | None                                                                        | Low                                                      |
| `teams.setTeamDisabled`                                                                                                                              | mutation                       | Admin only                                 | `requireAdmin`                                                              | Low                                                      |
| `publicContent.publicTournamentList`                                                                                                                 | query                          | Public                                     | Public content only                                                         | Low                                                      |
| `playerHistory.logCalendarEngagement`                                                                                                                | mutation                       | Public telemetry                           | No auth                                                                     | Low spam risk                                            |
| `playerHistory.getCalendarEngagementSummary/getPlayerHistory`                                                                                        | query                          | Public/member read                         | Safe summary/profile scoped by nickname                                     | Low/Medium                                               |
| `authDebug.getCurrentIdentityDebug`                                                                                                                  | query                          | Debug                                      | Returns identity debug                                                      | Low; ensure not used in prod UI                          |
| Internal `_internal*` functions                                                                                                                      | internal query/mutation/action | Internal only                              | Convex internal function surface                                            | Low                                                      |

## Sensitive Data Exposure Review

- `No. WhatsApp` and imported email are stored in `memberDatabaseRows` and returned by admin-only functions in `memberDatabase.ts` / `memberDatabaseAdmin.ts`.
- `/members` uses `memberDirectory.searchSafeMemberDatabaseRows`, whose `safeRow` projection excludes phone, email, rawRow, notes, and audit data.
- `/map` uses `memberDirectory.getMemberDistributionFromDatabase`, returning aggregate counts by province/city only.
- `/profile` displays the signed-in user's Clerk email from Clerk, plus own profile fields and safe member-link data. Linked database row uses masked email only.
- Backup exports are admin-only and shaped through `src/lib/backup-export`; push export is aggregate summary only.
- Push admin delivery logs store endpoint fingerprints, not full endpoint URLs.
- Public room/player/bracket queries expose participant names/nicknames/roles/ranks by design. If those are considered private, public query shaping should be revisited.

## Admin Surface Review

Admin pages reviewed:

- `/admin`
- `/admin/admins`
- `/admin/announcements`
- `/admin/backup`
- `/admin/badges`
- `/admin/bracket/:roomCode`
- `/admin/community`
- `/admin/database-member`
- `/admin/distribution`
- `/admin/teams`

The root Clerk gate bypasses `/admin` strictly so admins can reach the admin login gate without a Clerk member profile. Subroutes use `AdminLoginGate` or `getAdminToken` checks. Backend admin operations reviewed use `requireAdmin`.

Admin auth details:

- Admin token is opaque, random, stored in `adminSessions`, and expires after 12 hours.
- Browser stores token in `sessionStorage`, not `localStorage`.
- Admin password login uses PBKDF2-SHA256 with per-admin salt.
- Login is rate-limited per username through `pinAttempts`.
- Invitation PINs are generated with Web Crypto, stored only as SHA-256 hashes, expire, and are consumed atomically with Admin creation.

## User Surface Review

Member routes are guarded by Clerk and profile completion in `src/routes/__root.tsx`. The guard waits for Clerk/user/profile loading before redirecting and sends signed-in users without a profile to `/complete-profile`.

Public marketing routes are explicitly whitelisted: `/`, `/about`, `/turnamen`, `/faq`, `/map`. Auth redirects are sanitized to same-origin internal paths and block `//` open redirects.

Main gap: several Convex reads still trust `clerkUserId` arguments and should be upgraded to server-derived identity checks.

## OAuth/Auth Review

- `ClerkProvider` wraps the app and `ConvexProviderWithClerk` is used for Convex.
- Sign-in and sign-up render Clerk prebuilt UI; no custom password reset flow was found.
- OAuth callback hash states render a PLP loading overlay while Clerk continues the handshake.
- `getAuthRedirectUrls` forces fallback and force redirect URLs to avoid leaving signed-in users on auth pages.
- `captureRedirectTarget` allows only same-origin internal paths.
- Username/email sign-in compatibility is handled by `ClerkIdentifierInputPatch`, scoped to auth shell.
- Missing profile flow redirects to `/complete-profile`; OAuth does not bypass the profile gate.

## Portal Gate Review

- Canonical setting: `mabarSettings.portalStatus`.
- Admin mutation: `settings.setPortalStatus`, admin-gated by `requireAdmin`.
- Frontend global gate: `GlobalPortalGate` reads `settings.getSettings` and blocks non-admin/non-auth paths when `portalStatus === "maintenance"`.
- Loading state: user-facing routes hold on loading to prevent refresh-time bypass.
- Bypass routes: `/admin`, `/sign-in`, `/sign-up`.
- Backend defense: `players.submitPlayerToRoom` and `players.submitTeamToRoom` call `rejectIfPortalMaintenance`.
- Admin routes remain accessible while the portal is closed.

## Push Notification Review

Strengths:

- VAPID private key remains server-side.
- Public key query returns only the public key.
- Admin blast/test actions validate admin tokens.
- Raw subscription `p256dh` and `auth` are only available through internal queries.
- Delivery logs use endpoint fingerprints.
- Failed/gone subscriptions are marked inactive or deleted.

Risks:

- `sendPushToSelf` and `getMySubscriptions` should validate current server identity instead of trusting a supplied `clerkUserId`.

## File Upload/Import Review

Strengths:

- Member import upload URL generation is admin-only.
- Room OG/winner photo upload URL generation and linking are admin-only.
- Community image upload URL generation and linking are admin-only.
- Announcement image upload URL generation and URL resolution are admin-only.
- Member import preview/detail/table/export routes are admin-only.
- CSV export audit logging is admin-only.

Risks:

- File content type/size enforcement is mostly client-side; server linking trusts Convex storage IDs after admin auth.
- No arbitrary local file path handling was found.

## Deployment/Env Review

Findings:

- Only `.env.example` is tracked by git.
- `.gitignore` blocks `.env`, `.env.local`, `.env.*`, `*.env`, and local variants while allowing `.env.example`.
- `.env.example` uses placeholders and comments, not real secret values.
- `scripts/check-env-safety.mjs` blocks tracked env files and can fail if active local `CONVEX_DEPLOYMENT` is production with `--require-staging`.
- `vercel.json` build command is `npm run build`; Convex deploy is documented as manual, reducing accidental backend deploy through Vercel.
- `CLERK_JWT_ISSUER_DOMAIN` is documented in production readiness and required by `convex/auth.config.ts`.
- Staging deploy target `hardy-panther-832` is documented in `docs/STABLE_ROUTES.md` and `STAGING.md`.
- Production target `mellow-ermine-742` appears in documentation/tests only during this audit; no deploy was run.

Notes:

- `.env.example` includes placeholder-looking `CLERK_SECRET_KEY=sk_test_xxx`. It is not a real secret, but for clarity it could be changed to `CLERK_SECRET_KEY=replace_me`.

## Recommended Fix Plan

### Quick Fixes

- Add server-identity enforcement to `push.getMySubscriptions`.
- Add server-identity enforcement to `pushActions.sendPushToSelf`.
- Add server-identity enforcement to `profiles.getMyProfile`.
- Update stale comments in `convex/authz.ts`.

### Next Phase

- Convert all "my" queries to derive or verify Clerk identity server-side:
  - `memberLink.getMyMemberLinkStatus`
  - `attendance.getMyAttendance`
  - `tournamentResponses.getMyResponse`
  - `tournamentParticipation.getMyTournamentParticipation`
  - `tournamentParticipation.listMemberPickerOptions`
- Remove returned `clerkUserId` from member picker results unless strictly required.
- Decide whether public room player lists should remain public by product policy.

### Later Hardening

- Add server-side upload metadata/type validation where Convex storage metadata supports it.
- Add abuse/rate controls for:
  - profile creation/update attempts
  - member claim requests
  - room/team registration submissions
  - push subscription churn
  - announcement send attempts
- Add explicit tests asserting every admin Convex function calls `requireAdmin`.
- Add tests for portal closed direct mutation attempts.
- Completed: the disabled PIN login tab and shared-PIN Admin registration path are no longer exposed.

## Not Changed

Audited but not modified:

- Clerk auth UI and OAuth flow.
- Admin auth implementation.
- Member matching/linking behavior.
- MLBB-ID-first linking logic.
- Push delivery logic.
- Excel import behavior.
- Portal gate implementation.
- Room/team/bracket logic.
- Deployment scripts.
- Production configuration.
