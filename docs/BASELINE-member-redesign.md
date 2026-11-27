# Production baseline for the member UI/UX redesign

Stable starting point after the Convex → Supabase/R2 migration. The redesign (owner's native
Pencil.dev design) must change presentation only: keep every backend contract below unchanged.

## Release state
- Canonical branch `production/plp-canonical` in `/Users/masjak/Developer/teamsplitterplp-hermes-release`; see `HANDOFF_CURRENT.md` for the latest commit and Vercel deployment id (rollback procedure: `docs/RELEASE-ROLLBACK.md`).
- Supabase PROD `suvtgnqkjbafvaqcnpes`, DEV `rlbyswuwtbhssbicgeao`; migration history in `supabase_migrations.schema_migrations` (repo files in `supabase/migrations/`).
- Cutover evidence: `docs/migration/runtime-cutover-evidence-2026-11-26.md`, `docs/migration/convex-source-write-cutoff-2026-11-26.json`.

## Runtime architecture
- UI: TanStack Start + React; components call Convex-style hooks (`useQuery/useMutation/useAction` from `convex/react`, references via `anyApi`/`api`). `getConvexClient()` returns `PlpRuntimeClient` (`src/lib/plp-runtime-client.ts`), so hooks and function names are the API contract.
- Backend: Supabase Edge `plp-runtime` executes the original `convex/*.ts` functions (source `supabase/runtime/`, bundle `scripts/runtime/build.mjs`). Data: `plp_runtime.documents` (Convex document shape, original `_id`s); settings + admin auth in `plp_app` (plp-admin).
- Storage: R2 through `cloudflare/workers/plp-media` (signed URLs from `ctx.storage`). Landing images: `plp-public-landing-assets`.
- Background: pg_cron → runtime scheduler (`supabase/runtime/scheduler.ts`). Realtime: refetch on `public.plp_runtime_table_versions_v1` changes, focus, 30 s fallback.
- Public landing/about/turnamen read sanitized RPCs (`plp_public_landing_summary_v1`, `plp_public_tournament_list_v1`) — not part of the member redesign.

## Authentication boundaries
- Members: Clerk (production issuer `https://clerk.pakloginpak.web.id`, JWT template `convex`). Member functions derive identity only from the verified token (`requireCurrentClerkUserId`); arguments such as `clerkUserId` are ignored for authorization. Do not pass or trust client identity fields.
- Admins: username/password via `plp-admin` (opaque session token in browser storage, `src/lib/admin-auth.ts`), RBAC capabilities in `plp_app.admin_access`; runtime admin functions take `adminToken`.
- Private schemas (`plp_runtime`, `plp_app`, `plp_domain`) are not exposed through PostgREST.

## Member route inventory (route → runtime functions it calls directly)
- `about`
- `app-launch`: profiles.getMyProfile 
- `auth-callback`: profiles.getMyProfile 
- `community-invite.$notificationId`: communityInviteCampaigns.resolveInvite 
- `complete-profile`
- `distribution-map`: distributionSnapshots.listAll memberDirectory.getLiveMemberDistribution 
- `faq`
- `history`: playerHistory.getPlayerHistoryPage 
- `home`: analytics.recordEvent notifications.unreadSummary profiles.getMyProfile 
- `inbox_.$notificationId`: communityInviteCampaigns.getInviteState communityInviteCampaigns.recordInviteOpened communityInviteJoinClaims.getMyJoinClaim communityInviteJoinClaims.submitMyJoinClaim notifications.getAdminDetail notifications.getMineDetail notifications.markAdminRead notifications.markRead notifications.resolveAttachment 
- `inbox`: notifications.listMine 
- `index`
- `jadwal-turnamen`
- `jadwal`
- `komunitas-mlbb-indonesia`
- `komunitas-mobile-legends-bapak-bapak`
- `mabar-mlbb-malam`
- `map`
- `members`: memberDirectory.searchSafeMemberDatabaseRows 
- `merch.$slug`
- `merch.checkout`: merchOrders.getCheckoutPreview merchOrders.submitOrderRequest 
- `merch.order-success.$orderNumber`: merchOrders.getMyOrderByNumber 
- `merch.order-success`
- `merch`
- `profile`
- `room_`
- `room.$roomCode.bracket`: brackets.getBracketBoard players.listPlayersByRoom rooms.getRoomByCode 
- `room.$roomCode`
- `sign-in`
- `sign-up`
- `sponsor-komunitas-gaming`
- `t`: brackets.listBrackets rooms.listRooms 
- `team.$roomCode.$teamSlug`: brackets.getBracketBoard players.listPlayersByRoom rooms.getRoomByCode 
- `tournament.$tournamentId.player.$participantId`: tournaments.getPublic 
- `tournament.$tournamentId`: tournaments.getPublic 
- `turnamen-mlbb-komunitas`
- `turnamen`
- `upcoming-event`

Routes without listed functions delegate to feature components. Member business logic lives in
`convex/` (unchanged) and client adapters in `src/lib/` and `src/features/`:

## Member feature modules (component/hook → runtime functions)
- `src/features/profile`: community.getCommunitySettings memberLink.getMyMemberLinkStatus profiles.getMyPendingProfileUpdate profiles.getMyProfile profiles.submitOnboarding profiles.updateProfile publicReviews.submit 
- `src/features/room`: brackets.getBracketBoard players.getValidPlayerCountByRoom players.listPlayersByRoom profiles.getMyProfile rooms.getRoomByCode rooms.listRoomsWithCounts roomTournamentSummary.getForRoom tournaments.getPublishedBracketForRoom 
- `src/features/onboarding`: community.getCommunitySettings memberLink.getMyMemberLinkStatus memberLink.linkMyMemberRow memberLink.requestMemberClaim profiles.getMyProfile profiles.submitOnboarding 
- `src/features/merch`: merch.getPublicLandingSettings 
- `src/components/home`: community.getCommunitySettings 
- `src/components/room`: (no direct calls)
- `src/components/auth`: (no direct calls)
- `src/lib/players.ts`: players.addManualPlayerToRoom players.adminSearchManualRoomPlayerCandidates players.assignRoomPlayerToTeamSlot players.assignTeamsToPlayers players.clearTeamAssignmentsForRoom players.deletePlayer players.getValidPlayerCountByRoom players.listEligibleSubstitutes players.listPlayers players.listPlayersByRoom players.markPlayerValid players.movePlayerToTeam players.moveRoomPlayerToReserve players.promotePlayerToTeam players.removeTeamFromRoom players.renameRegisteredTeam players.submitPlayer players.submitPlayerToRoom players.submitTeamToRoom players.substitutePlayer players.updatePlayer 
- `src/lib/rooms.ts`: rooms.archiveRoom rooms.closeRegistration rooms.closeRoom rooms.createRoom rooms.deleteRoom rooms.deleteRoomWithCascade rooms.finishRoom rooms.getLatestActiveRoom rooms.getRoomByCode rooms.listRooms rooms.openRegistration rooms.openRoom rooms.updateRoom 
- `src/lib/use-merch.ts`: merch.getFeaturedPublic merch.getLandingShowcase merch.getPublicBySlug merch.getPublicLandingSettings merch.getSourceMode merch.listPublic 

## Reusable UI
- Design primitives: `src/components/ui/` (shadcn-style, 50 files); shells `src/components/MobileShell.tsx`, `src/components/root/`, loading `PlpLoadingScreen.tsx`, errors `RouteErrorBoundary.tsx`.
- Member widgets reusable as data-bound units: `ProfileForm.tsx`, `HomeTab.tsx`, `RsvpCard.tsx`, `AttendanceCheckInCard.tsx`, `InAppNotificationPopup.tsx`, `PushOptInBanner.tsx`, `InstallAppPrompt.tsx`, `src/components/room/`, `src/components/bracket/`.

## Rules for the redesign
- Keep function names, argument shapes and return shapes; add new backend behavior only as new functions.
- Keep identity on the server (Clerk token); never send identity fields as authorization.
- Keep `RootApp` SPA-shell hydration logic (`getRootRenderPath`) and the `/` landing untouched.
- Verify with `npm test`, the admin crawl (`scripts/e2e/admin-supabase-crawl.mjs`) and member E2E before release.

## Production baseline update (2026-11-27)
- Deployment `dpl_APXNukLmYaUhFf3quS3Hxq3J4wHd` / `dcdf26b`. Member fixes since baseline: signed-out redirect to /sign-up?redirectTo (85620dc); app-launch uses the canonical runtime, Clerk nested routes `sign-up.$`/`sign-in.$`, assets 404 + SW HTML guard + preload reload (ba11420); runtime client refetches queries invalidated mid-flight — fixes "Loading profil lu Pak..." (dcdf26b).
- Profile gate contract: `undefined` = loading, `null` = confirmed absent → complete-profile, error → RouteErrorBoundary (never treated as absent). Queries may start before Clerk auth; the client re-runs them when auth arrives.
- Redesign must keep: route files `sign-up.$.tsx`/`sign-in.$.tsx`, `public/sw.js` HTML guard + CACHE_VERSION bump per SW change, `vercel.json` rewrite excluding `/assets/`.

## Deferred performance backlog
### MEMBER-PERF-001 — login / Google OAuth perceived slowness (P2)
Owner: after logout, the login page and Google login feel slow. Not a functional failure. Measure before changing (cold vs warm start, time to interactive form, logout→login ready, OAuth callback→home, profile lookup latency); then investigate Clerk init, token acquisition, profile query waterfall, bundle size/code splitting, splash minimum duration. Do not replace Clerk, weaken security, or reintroduce auth races.

## Redesign entry conditions (2026-11-27)
- Migration closed by owner; backend, Clerk, Supabase runtime, R2, Hermes are frozen contracts for the redesign.
- Before the redesign's first production release: complete MEMBER-SEC-001, MEMBER-SEC-002, MEMBER-QA-001 (docs/MIGRATION-CLOSURE.md) and start from a canonical branch containing `dcdf26b`.
- Regression harness: `npx vitest run` (4,593 tests), scripts/e2e/prod-admin-e2e.mjs, scripts/e2e/admin-supabase-crawl.mjs, scripts/runtime-member-e2e.mjs, scripts/runtime-concurrency.mjs.
- Design source: the approved native Pencil.dev member design (not modified by the migration).
