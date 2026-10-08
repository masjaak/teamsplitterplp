# Admin section matrix

Baseline 76aa9b9. Implementation status reflects repository evidence; production status remains UNKNOWN without authenticated evidence. Reachable legacy aliases are SHARED_ACTIVE, not dead implementations. Duplicate spaced copies are LEGACY_SUPERSEDED; see dead-code manifest. Existing public/member consumers and Hermes semantics are preservation boundaries.

| Section | Implementation status | Canonical route | Aliases/supporting routes | React feature owner | Capability | Frontend/backend gate | API modules | Tables | Tests | Production status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Dashboard | ACTIVE_WORKING | `/admin` | None | `src/features/admin/dashboard/DashboardPage.tsx`; shared overview at `src/features/admin/shared/overview/` | dashboard | Nav registry + shared route gate; dashboard widgets require dashboard; Hermes status card requires hermes_ops | tournaments,communityStats,hermesOps | rooms,tournaments,tournamentParticipants,signedUsers,profiles,brackets,publicReviews,landingImageAssets,tournamentResponses,pushSubscriptions,pushAnnouncements,analyticsEvents,analyticsCounters,Hermes operational tables | dashboard capability, widget labels, query activation/limits, route architecture; mounted capability admission | UNKNOWN |
| Hermes Ops | ACTIVE_WORKING | `/admin/hermes` | None | `src/features/admin/hermes/HermesOpsPage.tsx` + runtime, health, control, and metrics components | hermes_ops | TOKEN; capability backend | `hermesOps` facade + analytics, read-model, learning, outbound, and validation helpers | Hermes agents/flags/events/outbound/interactions/learning, profiles, adminAccess, invitation settings/campaigns/recipients/claims | API facade, runtime isolation, report, learning, outbound, UI, and architecture contracts | UNKNOWN |
| Analytics | ACTIVE_WORKING | `/admin/analytics` | /admin/distribution | `src/features/admin/analytics/AnalyticsAdminPage.tsx` + `CommunityAnalytics.tsx` | analytics | Nav registry + shared route gate; backend analytics guards on admin snapshot APIs | distributionSnapshots,communityCensus,memberDirectory,communityStats,landingStats | distributionSnapshots,signedUsers,profiles,memberDatabaseRows | census/snapshot/privacy/lifecycle/map projection, capability integration | UNKNOWN |
| Database Member | ACTIVE_WORKING | `/admin/database-member` | None | `src/features/admin/member-database/DatabaseMemberPanel.tsx` | member_database | TOKEN + shared route gate; member_database backend | memberDatabase,memberDatabaseAdmin,memberLink | memberDatabaseRows,memberImports,memberClaims,memberDatabaseAuditLogs,profiles | memberDatabaseAdminFlow/route/UI/import lifecycle/privacy | UNKNOWN |
| Verifikasi Member | ACTIVE_PARTIAL | `/admin/member-verification` | None | `src/features/admin/member-verification/MemberVerificationAdminSection.tsx` | member_review | TOKEN; all active APIs member_review; 8 uncalled ADMIN compatibility APIs UNKNOWN | profiles,communityInviteCampaigns,communityInviteJoinClaims | profiles,profileUpdateRequests,notificationCampaigns,notificationCampaignRecipients,communityInviteAuditLogs,communityInviteJoinClaims,communityInviteJoinClaimAuditLogs,notifications | verification reactive/lifecycle/buckets/invitation/capability persistence | UNKNOWN |
| Player Badges | ACTIVE_PARTIAL | `/admin/player-badges` | /admin/badges | `src/features/admin/player-badges/PlayerBadgesAdminPage.tsx` + `BadgeManagement.tsx` | player_badges | TOKEN; player_badges capability writes/public reads | player_badges | playerBadges,players,profiles,rooms,brackets | mounted badge lifecycle/architecture/award/auth/route smoke | UNKNOWN |
| Tournament Management | ACTIVE_PARTIAL | `/admin/tournaments` | /admin/tournaments/new, /admin/tournaments/$tournamentId, /admin/tournaments/rooms, /admin/tournaments/legacy, /admin/tournaments/legacy-tools | `src/features/admin/tournaments/TournamentDetailPage.tsx` + lifecycle header and Overview, Participants, Format, Matches, Settings, and Activity workflow owners | tournament_management | Frontend gates; private `api.tournaments.*`, `competitive_selection.*`, room mutations, and active player operations map to matching capabilities; one uncalled player compatibility mutation remains UNKNOWN | tournaments | tournaments,tournamentParticipants,tournamentStages,tournamentMatches,rooms,players,roomCompetitiveSelections,teamCatalog,auditLogs | mounted query admission, capability guard regression, tournament lifecycle/integration/recovery/selection/UI, admin-tournaments.md | UNKNOWN |
| Team Management | ACTIVE_PARTIAL | `/admin/team-management` | /admin/teams | `src/features/admin/teams/TeamManagementAdminPage.tsx` + `TeamManagementSection.tsx` | team_management | TOKEN; team_management toggle/public reads | teams | teamCatalog,teamCatalogSettings | catalog/identity/IA | UNKNOWN |
| Bracket Match | ACTIVE_PARTIAL | `/admin/bracket-match` | /admin/bracket/$roomCode | `src/features/admin/bracket/BracketMatchRoutePage.tsx` + `BracketMatchSection.tsx`, `BracketRoomShell.tsx` | bracket_match | CAP; bracket_match/private, shared builder/reset OR tournament_management | tournaments,brackets,attendance,tournamentResponses | tournaments,tournamentParticipants,tournamentStages,tournamentMatches,brackets,bracketMatches,rooms,players | mounted admission/lifecycle, persisted access, architecture, pairing/runtime/bracket/schedule | UNKNOWN |
| Announcements | ACTIVE_PARTIAL | `/admin/announcements` | None | `src/features/admin/announcements/AnnouncementsPanel.tsx` | announcements | TOKEN + SHELL; announcements on feature APIs + send internal | push,pushActions,notifications | pushAnnouncements,pushSubscriptions,profiles,userNotifications,notificationDeliveries,announcementDeliveries | notification/push/action; idempotent retry count defect recorded in admin-announcements.md | UNKNOWN |
| Review Approval | ACTIVE_PARTIAL | `/admin/review-approval` | None | `src/features/admin/review-approval/ReviewApprovalPage.tsx`, `useReviewApproval.ts`, `ReviewApprovalPanel.tsx` | review_approval | TOKEN + shared shell; review_approval on all six private APIs | publicReviews | publicReviews,profiles | public review/admin sync/UI | UNKNOWN |
| Merch Management | ACTIVE_PARTIAL | `/admin/merch` | None | `src/features/admin/merch/MerchAdminSection.tsx` + focused workflow owners | merch | TOKEN; merch capability for active callers | merch,merchVariants,merchOrders | merchProducts,merchProductImages,merchProductVariants,merchSettings,merchOrders,merchOrderItems,merchOrderEvents | mounted editor lifetimes/merch/orders/variants/catalog/cart | UNKNOWN |
| Community Settings | ACTIVE_BROKEN | `/admin/community-settings` | /admin/community | `src/features/admin/community/CommunitySettingsPage.tsx` + `CommunityForm.tsx` | community_settings | frontend+backend capability | community | communitySettings,_storage | community component/upload/integration | ACTIVE_BROKEN |
| Landing Assets | ACTIVE_PARTIAL | `/admin/landing-assets` | None | `src/features/admin/landing/LandingAssetsPage.tsx` + focused asset/slide components; `src/features/admin/shared/shell/AdminFeatureRouteShell.tsx` | landing_assets | shared route gate; same capability on every private endpoint | landingAssets | landingImageAssets,landingAssetMigrations,communitySettings,_storage | landing/upcoming/public sync, capability denial/authorized draft readback | UNKNOWN |
| Kelola Admin | ACTIVE_WORKING | `/admin/admins` | None | `src/features/admin/admin-management/AdminManagementPage.tsx` + profile/security, invitation, and access sections | admin_management (Superadmin) | route login/shell boundary; Superadmin frontend/backend; own password separate | auth | admins,adminAccess,adminSessions,adminInvites,adminAuditLogs | management/access/invite/RBAC/session; `admin_.admins.tsx` is a thin route shell | UNKNOWN |
| Backup Center | ACTIVE_WORKING | `/admin/backup` | None | `src/features/admin/backup/BackupCenterPage.tsx` | backup | route owns login/shell; all backup and direct Sheets query/mutation entrypoints require `backup`; Sheets action passes through those guarded APIs | backups,sheetsBackup,sheetsBackupActions | backupExports and selected export datasets | backup/CSV/Sheets; `admin_.backup.tsx` is a thin route shell | UNKNOWN |
| Admin Inbox | ACTIVE_WORKING | `/admin/inbox` | None | `src/features/admin/inbox/AdminInboxContent.tsx` → `convex/notifications.ts` facade → `notificationModel.ts`, `notificationAdminOps.ts` | active admin ownership | route login/shell boundary; backend ownership | notifications | userNotifications,admins,adminAccess,profiles | adminInboxLifecycle/operational notification; 22-entrypoint parity harness; `admin_.inbox.tsx` is a thin route shell | UNKNOWN |
| Tournament Rooms | ACTIVE_PARTIAL | `/admin/tournaments/rooms` | /admin/tournaments/legacy | `src/features/admin/tournaments/RoomManagementPage.tsx` | tournament_management | Frontend gate is `tournament_management`; room mutations and active player mutations require it; room/player list projections remain public-compatible; one uncalled player mutation is UNKNOWN | rooms,players,tournaments | rooms,players,tournaments,brackets,auditLogs,_storage | room binding/time/delete/image/IA; one player compatibility API remains UNKNOWN | UNKNOWN |
| Tournament Legacy Tools | ACTIVE_PARTIAL | `/admin/tournaments/legacy-tools` | None | `src/features/admin/tournaments/LegacyRoomToolsPage.tsx` + `src/features/admin/competitive/CompetitiveRoomWorkflow.ts`, `useLegacySplitWorkflow.ts` + `src/features/admin/players/LegacyRoomPlayerActions.ts`, `PlayerRosterSection.tsx` → `PlayerRosterList.tsx`, `EditPlayerDialog.tsx`, `SubstitutePlayerDialog.tsx` | tournament_management | Query owner is capability-gated; active competitive-selection and player mutations require tournament_management; public room reads remain public-compatible; one uncalled player mutation is UNKNOWN | `competitive_selection` facade + `competitiveSelectionModel.ts`, `competitiveSelectionPreview.ts`, `competitiveSelectionStorage.ts`, `competitiveTeamApply.ts`, `competitiveTeamGeneration.ts`; rooms,players,brackets,teams | rooms,players,roomCompetitiveSelections,roomCompetitiveTeamGenerations,teamCatalog,brackets,auditLogs | selection/team/admin buttons/slot/IA, architecture boundary | UNKNOWN |

## Context packets

Every section shares session lifecycle/access resolver, AdminShell/nav, Convex client, errors and UI primitives. Frontend state is local form/selection/busy state with reactive canonical queries; Review Approval derives rows/counts/filters directly from its reactive query. Canonical routes importing alias route implementations must migrate to shared domain owners while keeping both URLs.

Admin chrome ownership is decomposed under `src/features/admin/shared/shell/`: `AdminShell.tsx` (205 lines), `AdminHeader.tsx` (249), `AdminSidebar.tsx` (192), `AdminSearch.tsx` (134), and `AdminNotifications.tsx` (247). `src/components/admin/AdminNav.tsx` remains a one-line compatibility facade for the two original exports. The largest module is 249 lines; its source dependencies and navigation assertions remain covered by tests.

### Dashboard

`/admin` → 36-line `src/routes/admin.tsx` session/login + shared shell boundary → `src/features/admin/dashboard/DashboardPage.tsx` tournament summary and error presentation → shared `src/features/admin/shared/overview/AdminDashboardWidgets.tsx` operational overview (also used by Legacy Room Tools) → `tournaments.dashboardSummary`, `communityStats.getAdminDashboardStats`, `communityStats.getAdminAnalyticsStats`, nested `hermesOps.getOps` → dashboard route capability + API guards `dashboard`; nested Hermes API guard `hermes_ops`.

Consumers: admin navigation and the Legacy Room Tools compatibility route; no public/member consumer. Tests: widget label/error-boundary source contract, mounted dashboard/Hermes capability admission, route/nav/API capability integration, aggregate query limits and Hermes card contract. Shared dependencies: session/access/nav/client/errors/UI; operational overview dependencies include review, landing-assets, team, bracket, announcement and Hermes destinations.

Sources: `dashboardSummary` collects rooms, tournaments and tournamentParticipants; community stats read signedUsers, rooms, brackets, publicReviews, landingImageAssets, tournamentResponses, pushSubscriptions and pushAnnouncements; analytics stats read analyticsEvents and analyticsCounters; Hermes reads its operational tables. Dashboard backend guards match the `dashboard` route capability. The shared overview skips both dashboard statistics queries until `dashboard` is granted; it mounts Hermes status only when `hermes_ops` is granted. Legacy Room Tools embeds the same capability-aware overview. Overview destination links also render without checking each destination capability; destination route gates remain authoritative.

Dependencies: `@/components/admin/AdminLoginGate`, `@/components/admin/AdminNav`, `@/lib/admin-auth`, `@/lib/admin-session-lifecycle`, `@/features/admin/shared/overview/AdminDashboardWidgets`, `./DashboardPrimitives`.

Duplicate implementations: spaced copies excluded; otherwise alias composition of one live owner. Dead candidates: only paths proven in manifest.

### Hermes Ops

`/admin/hermes` → 30-line `src/routes/admin_.hermes.tsx` auth/shell boundary → `src/features/admin/hermes/HermesOpsPage.tsx` owns the refresh timer, period selection, pending feature/pattern state and mutation callbacks → `HermesOpsHealth`, `HermesOpsControls`, and `HermesOpsMetrics` render read-only projections → hermesOps.getOps, hermesOps.setFeatureEnabled, hermesOps.approveLearningPattern, hermesOps.rejectLearningPattern → TOKEN; backend `hermes_ops` capability → 696-line `convex/hermesOps.ts` public-path facade (24 registered endpoints) → `hermesOpsAnalytics.ts`, `hermesOpsReadModel.ts`, `hermesOpsLearning.ts`, `hermesOpsOutbound.ts`, `hermesOpsFeatureControl.ts`, `hermesOpsTournamentEvents.ts`, `hermesOpsReports.ts`, and `hermesOpsUtils.ts` → Hermes agents/flags/events/outbound/interactions/learning, profiles, adminAccess, community invite settings/campaigns/recipients/claims.

Consumers: Hermes runtime/bridge and operational event producers in community invite claims and profile review workflows. Tests: `hermesOps.test.ts`, `hermesObservability.test.ts`, `hermesAdminBridge.test.ts`, `hermesTournamentOps.test.ts`, `hermesOnboarding.test.ts`, profile/invite integrations, API facade contract, Hermes UI/isolation, and architecture bounds. Shared dependencies: session/access/nav/client/errors/UI; additional domain imports are inventoried below. The facade retains authentication, validators and all registered Convex path names; implementation owners are bounded modules, and the facade contract fixture freezes names, kinds, args and exported helpers.

Dependencies: route/session/shell in `@/components/RouteErrorBoundary`, `@/components/admin/AdminLoginGate`, `@/components/admin/AdminNav`, and `@/features/admin/shared/AdminRouteAuth`; feature dependencies in `@/components/ui/switch`, `@/lib/errors`, `@/lib/admin-auth`, `@/lib/hermes-ops`, `@/lib/relative-time`, `@/lib/use-admin-mutation`, and `convex/hermesOpsModel`. The feature no longer imports another route.

Duplicate implementations: spaced copies excluded; otherwise alias composition of one live owner. Dead candidates: only paths proven in manifest.

### Analytics

`/admin/analytics` (legacy alias `/admin/distribution`) → thin `src/routes/admin_.analytics.tsx` and `src/routes/admin_.distribution.tsx` → `src/features/admin/analytics/AnalyticsAdminPage.tsx` → `CommunityAnalytics.tsx` local form/selection state + reactive projection → distributionSnapshots.listAdmin, distributionSnapshots.getLiveCensus; mutations generate, publishGenerated, archive → `requireAdminCapability(..., "analytics")` → `convex/distributionSnapshots.ts` → `communityCensus.ts` reads signedUsers,profiles,memberDatabaseRows and snapshot history from distributionSnapshots. Public consumers use getActive, listAll and getCityMembers; full context, lifecycle behavior, privacy boundary and query cardinality: `admin-analytics.md`.

Consumers: public homepage, public distribution map and city drawer, landing/community statistics. Tests: census/snapshot/privacy/lifecycle/map projection/capability. Shared dependencies: session/access/nav/client/errors/UI; additional domain imports are inventoried below.

Dependencies: `@/lib/admin-auth`, `@/lib/errors`, `@/components/admin/AdminLoginGate`, `@/components/admin/AdminNav`, `@/lib/use-slow-loading`, `@/lib/distribution-snapshots`.

Duplicate implementations: spaced copies excluded; otherwise alias composition of one live owner. Dead candidates: only paths proven in manifest.

### Database Member

`/admin/database-member` → 41-line route token/focus boundary + shared shell capability gate → `DatabaseMemberPanel` persistent importer/tab/filter state + conditionally mounted focused workflows → memberDatabase.createMemberImport, memberDatabase.addMemberImportRows, memberDatabase.finalizeMemberImport, memberDatabase.markMemberImportFailed, memberDatabaseAdmin.recordCsvExport, memberDatabase.listMemberImports, memberDatabase.listMemberDatabaseRows, memberDatabaseAdmin.listMemberRowsForExport, memberDatabase.getMemberDatabaseRowDetail, memberLink.listPendingMemberClaims, memberLink.reviewMemberClaim, memberDatabase.getMemberDatabaseStats, memberDatabaseAdmin.getMemberImportDetail, memberDatabaseAdmin.resolveMemberDuplicate, memberDatabaseAdmin.markMemberRowStatus, memberDatabaseAdmin.listMemberDatabaseAuditLogs, memberDatabaseAdmin.updateMemberDatabaseRow → TOKEN + shared route gate; member_database backend / member_database → convex/memberDatabase.ts, convex/memberDatabaseAdmin.ts, convex/memberLink.ts → memberDatabaseRows,memberImports,memberClaims,memberDatabaseAuditLogs,profiles.

Consumers: member profile/eligibility/reminder/invitation and Hermes. Tests: memberDatabaseAdminFlow/route/UI. Shared dependencies: session/access/nav/client/errors/UI; additional domain imports are inventoried below.

Dependencies: `@/lib/errors`, `@/lib/admin-auth`, `@/lib/use-admin-mutation`, `@/components/admin/AdminLoginGate`, `@/components/admin/AdminNav`, `@/lib/admin-session-error`, `@/lib/use-slow-loading`, `@/lib/member-admin`, `@/lib/member-import`, `@/components/ui/soft-select`, `@/lib/admin-member-select`.

Duplicate/dead candidates: `memberDatabaseAdmin.listDuplicateMemberGroups` has no app caller; the UI uses the canonical export feed plus client grouping. It remains UNKNOWN and is retained as a public Convex compatibility API. Spaced copies are excluded; otherwise aliases compose the canonical feature owner.

Workflow owners and state compatibility: `docs/architecture/admin-member-database.md`. Largest owner is the 392-line persistent panel; all other domain modules are below 300 lines. Canonical indexed paths remain search_normalized/by_importId_createdAt/by_status_createdAt/by_createdAt for rows, by_uploadedAt for imports, and by_status for claims. No indexes or query sources changed. All 22 private endpoints enforce member_database (10 memberDatabase, 8 memberDatabaseAdmin, 4 memberLink). Thirteen generic guards previously allowed unrelated active admins; isolated denial/readback regressions prove the defect and fix. Caller audit found no shared shell/verification/member caller of those 13 private endpoints. The import audit found stale asynchronous state dispatch and missing persisted failure/terminal checks; current-state dispatch, failed-history recording and preview-only writes are covered by mounted and Convex integration regressions. Partial rows are retained for inspection. Authenticated member identity/link endpoints and all returned session labels/audits remain compatible. The legacy claimed presentation, client duplicate ordering, and existing feed caps remain unchanged. Production health is UNKNOWN.

### Verifikasi Member

`/admin/member-verification` → 122-line token/search/auth route + shared member_review gate → `MemberVerificationAdminSection` page composition → independent useMemberVerificationRows/useMemberVerificationActions + bounded card/query-state/rollout presenters and persistent invitation tools → profiles.approveMemberVerificationProfile, profiles.markMemberVerificationNeedsReview, profiles.rejectMemberVerificationProfile, profiles.banMemberVerificationProfile, profiles.restoreMemberVerificationPending, profiles.approveProfileUpdateRequest, profiles.rejectProfileUpdateRequest, profiles.bulkVerifyExistingProfiles, profiles.getMemberVerificationCounts, profiles.listMemberVerificationProfiles → TOKEN; member_review at every active backend registration → convex/profiles.ts, convex/communityInviteCampaigns.ts, convex/communityInviteJoinClaims.ts → profiles,profileUpdateRequests,profileVerificationAuditLogs,signedUsers,notificationCampaigns,notificationCampaignRecipients,communityInviteAuditLogs,communityInviteJoinClaims,communityInviteJoinClaimAuditLogs,notifications.

Consumers: member profile/eligibility/reminder/invitation and Hermes. Tests: verification reactive/lifecycle/buckets/invitation. Shared dependencies: session/access/nav/client/errors/UI; additional domain imports are inventoried below.

Dependencies: `../../../../convex/_generated/api`, `@/lib/admin-auth`, `@/lib/admin-runtime`, `@/lib/errors`, `@/lib/onboarding-eligibility`, `@/lib/use-admin-mutation`, `./CommunityInviteNeedsReviewTools`, `./memberVerificationState`.

Duplicate implementations: spaced copies excluded; otherwise alias composition of one live owner. Dead candidates: only paths proven in manifest.

Workflow ownership and subscription/state compatibility: `docs/architecture/admin-member-verification.md`. Main feature 1,316 → 241 lines; invitation tools 1,010 → 403; state helper 566 → 441 with compatible type reexports. Query sizing, legacy response fallback, independent counts/rows, stale-page guards, mutation acknowledgment/toasts and invitation forms/selection/reset rules are preserved. All 13 listed owners are below 500 lines. Existing JoinClaimsPanel remains 396 lines. Backend permission/query ceilings and production health remain separate audit work; this checkpoint changes no backend or business behavior.

Profile backend ownership: `docs/architecture/profile-backend.md`; the original 2,685-line module is a 390-line registered facade over eleven bounded plain owners (largest 470 at extraction). Query projection/pagination, onboarding/editing, update review, exports, policy/search and verification actions have coherent owners. Hermes Onboarding, invitation campaigns and claims import plain shared helpers; all registered API paths/validators/guards and existing helper exports remained compatible during structural movement. Invitation backend ownership is documented in `community-invitation-backend.md`: campaigns 1,491 → 308-line facade over five owners (largest 432); claims 738 → 654-line orchestration + 90-line review helpers. No verification policy or data writes changed during movement. A separate guard fix aligns all 27 active APIs with member_review; the uncalled generic status mutation retains its existing guard. Eight uncalled generic admin APIs retain UNKNOWN ownership pending proof. A separate admission fix preserves completeness/counts while deriving canApprove from canonical Hermes proof, blocking premature claim approval and disabling a revoked open confirmation. Authenticated production workflow proof remains pending; tests alone do not establish production status.

### Player Badges

`/admin/player-badges` + `/admin/badges` → two route-definition shells → `src/features/admin/player-badges/PlayerBadgesAdminPage.tsx` (28 lines; shared token/focus/login/shell owner) → `BadgeManagement.tsx` (316 lines; independent manual/auto-award form state + reactive badge list) → player_badges.listPlayerBadges, player_badges.addPlayerBadge, player_badges.removePlayerBadge, player_badges.autoAwardChampionBadges → TOKEN; capability writes/public reads / player_badges → convex/player_badges.ts → playerBadges,profiles,rooms,players,brackets.

Consumers: Profile getMyBadges (server-owned member query), public room badge provider and code seed. No Hermes/Inbox command. listBadgesForNicknames is public, statically uncalled and retained UNKNOWN. Tests: mounted form lifecycle, pure award rules, architecture/capability parity, member identity, both URL smoke checks. Backend is bounded at 208 lines; all three mutations already enforce player_badges. Known observations requiring separate behavior regressions: compact auto-award nickname misses spaced member/public identity; requested finalist option lacks runner-up input and display tier support. State/ownership contracts: `admin-player-badges.md`. Shared dependencies: session/access/nav/client/errors/UI; additional domain imports are inventoried below.

Dependencies: `@/lib/player-badges`, `@/components/ui/soft-select`, `@/lib/errors`, `@/lib/admin-auth`, `@/lib/use-admin-mutation`, `@/components/admin/AdminLoginGate`, `@/components/admin/AdminNav`.

Duplicate implementations: spaced copies excluded; otherwise alias composition of one live owner. Dead candidates: only paths proven in manifest.

### Tournament Management

`/admin/tournaments` → `src/features/admin/tournaments/TournamentListPage.tsx` → `tournaments.list` / `dashboardSummary` → `convex/tournaments.ts`.
`/admin/tournaments/$tournamentId` → `TournamentDetailPage.tsx` → shared `model/types.ts` and `tabs/` workflow owners → `tournaments.getAdmin`, plus tab-scoped `previewStage`, `previewPermanentDelete`, and `healthCheck` → `convex/tournaments.ts`.
`/admin/tournaments/rooms` and `/admin/tournaments/legacy` compose `RoomManagementPage.tsx`; `/admin/tournaments/legacy-tools` retains a separate hidden compatibility owner. `/admin/tournaments/new` composes `TournamentNewPage.tsx`.

The detail, creation, and legacy-tools pages gate their query-owning content on `tournament_management`. Of 33 `api.tournaments.*` registrations, seven require either `tournament_management` or `bracket_match`, 22 require one specific capability, none rely on generic `requireAdmin`, three public/runtime endpoints have no admin guard, and one published room projection applies the verified-member policy. Tests cover unrelated-admin denial and authorized readback. Older room/player/competitive APIs outside `api.tournaments` still have generic guards used by Legacy Tools; these remain an explicit caller audit boundary. `requireAdmin` proves only active session/access.

Admin detail projection reads the tournament and linked room, participants/stages/matches through tournament-scoped indexes, room players and team-generation snapshots, and up to 30 related audit records. The member room consumes `tournamentParticipation` and published-bracket projections; the public tournament and player pages consume `getPublic`; Dashboard and Bracket Match share selected tournament queries. `tournamentParticipants` owns generated team roster and catalog identity. Full-table reads in `list`, `dashboardSummary`, and `roomOptions` need cardinality evidence before any index change.

The detail UI is now split into workflow owners under `tabs/`, participant review components, lifecycle controls, and a 671-line detail orchestrator. The registered `convex/tournaments.ts` module is a 264-line public API facade over focused handler and domain modules. API registrations, validators, and public Convex paths remain stable. See `admin-tournaments.md` for the domain contract, test set, and remaining behavior findings.

Consumers: member room/tournament/bracket/profile, Hermes operations. Tests: tournament lifecycle/integration/recovery/selection/UI. Shared dependencies: session/access/nav/client/errors/UI; additional domain imports are inventoried below.

Dependencies: `../../../../convex/_generated/api`, `../../../../convex/_generated/dataModel`, `@/components/admin/AdminLoginGate`, `@/components/admin/AdminNav`, `@/components/RouteErrorBoundary`, `@/features/admin/players/ManualPlayerDialog`, `@/components/ui/badge`, `@/components/ui/button`, `@/components/ui/input`, `@/components/ui/label`, `@/components/ui/soft-select`, `@/components/ui/dropdown-menu`, `@/lib/admin-auth`, `@/lib/errors`, `@/lib/member-admin`, `@/lib/tournament-format`, `@/lib/tournament-participant-export`, `@/lib/players`, `@/lib/rooms`, `@/lib/match-schedule`, `@/lib/tournaments`, `./TournamentRecoveryPanel`.

Duplicate implementations: spaced copies excluded; otherwise alias composition of one live owner. Dead candidates: only paths proven in manifest.

### Team Management

`/admin/team-management` + `/admin/teams` → two route-definition shells → `src/features/admin/teams/TeamManagementAdminPage.tsx` (shared token/focus/login/shell owner) → `TeamManagementSection.tsx` (117 lines; local busy state + reactive catalog projection) → teams.getTeamCatalogSettings → TOKEN; team_management toggle/public reads / team_management → convex/teams.ts → teamCatalog,teamCatalogSettings.

Consumers: member room/tournament/bracket/profile, Hermes operations. Tests: catalog/identity/IA. Shared dependencies: session/access/nav/client/errors/UI; additional domain imports are inventoried below.

Dependencies: `@/lib/branded-teams`, `@/components/ui/team-badge`, `@/lib/teams`, `@/lib/errors`, `@/lib/admin-auth`, `@/components/admin/AdminLoginGate`, `@/components/admin/AdminNav`.

Duplicate implementations: spaced copies excluded; otherwise alias composition of one live owner. Dead candidates: only paths proven in manifest.

Ownership/lifetime contract: `admin-teams.md`. Both canonical/alias routes are thin
route-definition shells; one 117-line feature owns original loading timer, per-code
busy state and reactive
settings readback. Architecture extraction preserves backend/API/schema/public identity.
Separate one-line capability fix protects the active toggle with team_management;
uncalled syncTeamCatalog retains generic compatibility. Seven runtime admission/
readback cases preserve normalization and identity; no schema or data migration.

### Bracket Match

`/admin/bracket-match` + `/admin/bracket/$roomCode` → thin route shells →
`bracket/BracketMatchRoutePage` (28-line shared token/focus/login/error/capability owner) →
`bracket/BracketMatchSection` (185-line selection/legacy composition),
`TournamentBracketPanel` (649-line complex builder orchestration),
`TournamentBracketBoard` (200-line stateless projection) → reactive selection/detail/
published-bracket state → tournaments.list, rooms.listRooms, tournaments.getPublishedBracket,
tournaments.getAdmin; previewStage/applyStage/publishStage/startStage → CAP bracket_match;
shared list/detail/builder/reset OR tournament_management; legacy edit/private detail
bracket_match → convex/tournaments.ts, convex/brackets.ts,
convex/attendance.ts, convex/tournamentResponses.ts → tournaments,participants,stages,
matches,brackets,bracketMatches,rooms,players.

Selected-room / legacy tools also compose `bracket/BracketAdminSection.tsx` (573 lines)
with focused `LegacyRoundRobinEditor` (94), `LegacyDoubleElimEditor` (53) and
`LegacyBracketMatchCard` (245). Existing public boards and registered backend APIs
remain unchanged. Mounted lifetime coverage and competition architecture checks protect
draft/schedule/view behavior. Selected-room route (26 lines) composes
`bracket/BracketRoomShell` (153): four reactive queries, combined loading deadline,
real roster adapters/derivation, RSVP/attendance/bracket children and exact-room links.
Canonical tournament backend decomposition and authenticated production proof remain unfinished.

Legacy `convex/brackets.ts` is a 286-line facade over six bounded internal owners:
policy (39), graph (277), lifecycle (161), builder (356), public queries (61), match
operations (318). Exact 16-registration/validator contract and persisted graph/lifecycle
baselines protect movement. Generic legacy admin guards and shared canonical tournament
permission ownership remain a separate unresolved checkpoint; no status promotion.

Consumers: member room/tournament/bracket/profile, Hermes operations. Tests: pairing/runtime/bracket/schedule. Shared dependencies: session/access/nav/client/errors/UI; additional domain imports are inventoried below.

Dependencies: `@/components/ui/alert-dialog`, `@/components/admin/AdminLoginGate`, `@/components/admin/AdminNav`, `@/components/ui/badge`, `@/components/ui/button`, `@/components/ui/soft-select`, `@/components/bracket/BracketBoardView`, `@/components/ui/team-badge`, `@/lib/admin-auth`, `@/lib/errors`, `@/lib/tournaments`, `@/lib/tournament-bridge`, `@/lib/branded-teams`.

Duplicate implementations: spaced copies excluded; otherwise alias composition of one live owner. Dead candidates: only paths proven in manifest.

### Announcements

`/admin/announcements` → 36-line route token/focus boundary + shared AdminShell capability gate → `AnnouncementsPanel` composer/audience/history subscription + keyed `AnnouncementHistoryItem` lazy detail state → push.getAnnouncementAudienceStats, push.listAnnouncementHistory, pushActions.sendPushToAllMembers, pushActions.sendAdminTestPushToSelf, push.generateAnnouncementImageUploadUrl, push.getAnnouncementImageUrl, push.deleteAnnouncement, push.listDeliveriesForAnnouncement → TOKEN + SHELL; announcements on feature APIs + send internal / announcements → convex/push.ts, convex/pushActions.ts, convex/notifications.ts facade, convex/notificationModel.ts, convex/notificationAdminOps.ts, convex/notificationAnnouncement.ts → pushAnnouncements,pushSubscriptions,profiles,userNotifications,notificationDeliveries,announcementDeliveries.

Consumers: admin navigation/dashboard, HomeTab latest announcements, MobileShell announcement popup, member Inbox/detail and service worker notification rendering. Tests: notification producers/reliability, audience/subscription, image, delivery summary/display, history accessibility, admin/public persistence integration and architecture boundaries. Shared dependencies: session/access/nav/client/errors/UI; additional domain imports are inventoried below.

Dependencies: `@/lib/errors`, `@/lib/admin-auth`, `@/components/admin/AdminLoginGate`, `@/components/admin/AdminNav`, `@/lib/use-slow-loading`, `@/lib/announcement-delivery-display`, `@/lib/internal-announcement-route`, `@/components/PushSubscriptionLifecycle`.

Duplicate implementations: spaced copies excluded; otherwise alias composition of one live owner. Dead candidates: only paths proven in manifest.

Composer state, upload preview/storage ID and separate test/broadcast idempotency refs stay in the mounted Panel (422 lines). Each keyed history row owns lazy detail fetch, stale-result cancellation and local retry (210 lines). Types are 67 lines. All six frontend private read/upload/history/delete endpoints enforce `announcements`, matching shared shell/navigation and the existing internal send guards. An idempotent broadcast retry omits `activeDeviceCount` from the internal mutation response although the action returns it to the Panel; this is a behavior defect recorded for the post-architecture phase in `admin-announcements.md`. Shared operational `listAllSubscriptions`, `getPushDebugStatus` and legacy `_internalValidateAdminToken` have no current frontend caller and retain their existing general-admin policy pending supporting API audit. The separate portal-maintenance `AdminAnnouncementsSection` has no runtime caller; retain its operational/copy ownership as UNKNOWN per the dead-code manifest. The 678-line `convex/push.ts` compatibility facade owns all 26 registrations, validators and guards; plain helpers live in `pushSubscriptionModel` (76), `pushAudience` (89) and `pushAnnouncementQueries` (248). `convex/notifications.ts` is now a 673-line compatibility facade over `notificationModel.ts` (479 lines), `notificationAdminOps.ts` (348 lines), and `notificationAnnouncement.ts` (111 lines). Its 22 `api.notifications.*` registrations and existing helper exports remain unchanged; the helper modules register no Convex endpoints.

### Review Approval

`/admin/review-approval` → route auth boundary → `AdminFeatureRouteShell` shared shell/error boundary → `ReviewApprovalPage` → `useReviewApproval` reactive query/filter/acknowledgment/action workflow + `ReviewApprovalPanel` presentation → `publicReviews.listForAdmin` → `publicReviews.setStatus`, `publicReviews.setVisibility`, `publicReviews.setRoleLabel`, `publicReviews.setReviewerModerationStatus` → shared shell + all private backend `review_approval` guards → `convex/publicReviews.ts` → `publicReviews`,`profiles`. Review Approval owns its page and workflow entry; it does not mount Landing queries or import Landing internals.

Consumers: public homepage/upcoming/reviews. Tests: public review/admin sync/UI. Shared dependencies: session/access/nav/client/errors/UI; additional domain imports are inventoried below.

Dependencies: `AdminFeatureRouteShell`/`AdminShell`, admin token, errors, review status helpers and public role labels. `ReviewApprovalPage` composes `useReviewApproval` and `ReviewApprovalPanel`; row/mutation types remain feature-local. The hook is active while this route is mounted. Review code imports no Landing internals, and the architecture gate protects that boundary.

Duplicate implementations: spaced copies excluded; otherwise alias composition of one live owner. Dead candidates: only paths proven in manifest.

Canonical review rows/counts/filters now follow query readback without permanent local overrides; blocked Approve matches backend refusal. Observed debt retained for separate regression-proven fixes: unknown payload rows still offer Approve; backend accepts a pending mutation target but handles it through the security-flagged branch. All six private APIs now use `review_approval`; the shared notification shell skips `pendingCount` until this capability is resolved and granted, preserving unrelated admin shells. Patch-then-throw moderation branches require integration proof of transaction behavior before classifying persisted outcomes.

### Merch Management

`/admin/merch` → 41-line token/focus route → `src/features/admin/merch/MerchAdminSection.tsx` (106) + focused showcase/ordering/catalog/editor/detail/media/preview/variant owners (largest 311) → persistent editor identity/draft + conditional workflow state + reactive projections → merch.listAdmin, merch.getCatalogSummary, merch.setShowOnLanding, merch.setLandingSortOrder, merch.getAdminSettings, merchOrders.getOrderingReadiness, merchOrders.setOrderingMode, merch.setVisibility, merch.setFeatured, merch.archiveProduct, merch.restoreProduct, merch.getAdminById, merch.createProduct, merch.updateProduct, merch.getProductWithImages, merch.generateUploadUrl, merch.attachImage, merch.removeImage, merch.reorderImages, merch.getAdminPreview, merchVariants.getVariantsByProduct, merchVariants.createVariant, merchVariants.updateVariant, merchVariants.setVariantActive, merchVariants.reorderVariants, merchVariants.generateVariantsFromSizes, merch.setProductOrderable → TOKEN; merch capability for active callers / merch → convex/merch.ts, convex/merchVariants.ts, convex/merchOrders.ts → merchProducts,merchProductImages,merchProductVariants,merchSettings,merchOrders,merchOrderItems,merchOrderEvents.

Consumers: public merch/home/checkout. Tests: merch/orders/variants/catalog/cart. Shared dependencies: session/access/nav/client/errors/UI; additional domain imports are inventoried below.

Dependencies: `../../convex/_generated/api`, `../../convex/_generated/dataModel`, `@/components/admin/AdminLoginGate`, `@/components/admin/AdminNav`, `@/lib/admin-auth`, `@/lib/errors`, `@/lib/admin-merch-serializer`.

Duplicate implementations: spaced copies excluded; otherwise alias composition of one live owner. Dead candidates: only paths proven in manifest.

Ownership/lifetime contract: `admin-merch.md`. Twenty-seven active private calls (19 catalog, six variant, two order APIs) and three
proven historical settings APIs enforce merch. Four uncalled private operations
retain generic guards pending ownership evidence. Thirty runtime denial cases,
session-state admission and granted readback/actor-label tests protect parity. Seven uncalled private operations retained; historical Merch ownership proven for three removed UI controls. Existing managed/static public behavior and member checkout ownership are preserved. Source observations requiring separate runtime proof: invalid ordering audit ID, optional-field update clearing and reactive dirty-draft replacement. Frontend and backend extraction preserve behavior/schema/capabilities. merch.ts is a
375-line facade over six plain owners (largest 355); merchOrders is 685 lines over
77-line order policy, with existing generateOrderNumber export preserved. merchVariants
remains 439 lines. API fixtures and original-body AST comparisons protect compatibility.

### Community Settings

`/admin/community-settings` (`/admin/community` alias) → thin route shells → `CommunitySettingsPage` → shared session unlock + `AdminShell` + `CommunitySettingsAccessGate` → `CommunityForm` local form/selection state and reactive `community.getAdminCommunitySettings` projection → `community.upsertCommunitySettings`, `community.generateCommunityImageUploadUrl`, `community.setHeroImage`, `community.clearHeroImage`, champion showcase create/update/delete/reorder/toggle → frontend+backend capability / community_settings → `convex/community.ts` → singleton-style `communitySettings` and `_storage`. `model.ts` owns response normalization and upload diagnostics; champion editor, settings fields and preview have focused owners. Full image lifecycle, API compatibility, query cardinality and production proof limits: `admin-community.md`. The stale pending-image overwrite bug now has desktop/mobile regression coverage; that local fix does not establish the reported production upload flow.

Consumers: public homepage/upcoming/reviews. Tests: community component/upload/integration. Shared dependencies: session/access/nav/client/errors/UI; additional domain imports are inventoried below.

Dependencies: generated Community API, errors, admin session token, upload helper, admin mutation/loading helpers, AdminLoginGate, AdminShell compatibility facade, shared Community route unlock state, and Community-local model/slide editor modules.

Duplicate implementations: spaced copies excluded; otherwise alias composition of one live owner. Dead candidates: only paths proven in manifest.

### Landing Assets

`/admin/landing-assets` → route auth boundary → `AdminFeatureRouteShell` shared shell/error boundary → `LandingAssetsPage` reactive `landingAssets.listAdmin` + `landingAssets.getUpcomingEventInitializationStatus` → pure `model.groupLandingAssets` → `LandingAssetsPanel` → `LandingAssetEditor` and `UpcomingEventAdminSection`/`UpcomingEventSlideEditor` local metadata/upload state → `landingAssets.initializeUpcomingEventSlides`, `landingAssets.createUpcomingEventSlide`, `landingAssets.reorderUpcomingEventSlides`, `landingAssets.generateUploadUrl`, `landingAssets.updateUpcomingEventSlide`, `landingAssets.setUpcomingEventSlideImage`, `landingAssets.setUpcomingEventSlideActive`, `landingAssets.deleteUpcomingEventSlide`, `landingAssets.upsert`, `landingAssets.removeImage` → frontend+backend `landing_assets` capability → `convex/landingAssets.ts` registered API facade (602 lines, 16 registrations) → plain `landingAssetImageProjection.ts` (118), `landingUpcomingEventProjection.ts` (123), and `landingAssetTypes.ts` (36) → `landingImageAssets`,`landingAssetMigrations`,`communitySettings`,`_storage`. Review Approval is mounted only on its own route. Legacy `listUpcomingEventAdmin` now uses the same capability; public queries remain public.

Consumers: public homepage/upcoming/reviews. Tests: landing/upcoming/public sync. Shared dependencies: session/access/nav/client/errors/UI; additional domain imports are inventoried below.

Dependencies: generated Landing Assets API/types, admin token, errors, public image optimizer, alert dialog/error boundary, and feature-local grouping, upload parser, image fields, panels and editors. `AdminFeatureRouteShell` is the only shared feature dependency with Review Approval; each route composes its own page. Landing Assets imports no Review Approval internals. The backend facade keeps every `api.landingAssets.*` registration, validator and capability guard; image/storage and event projection helpers are plain internal modules with no registrations or imports back to the facade.

Query/access paths: `listUpcomingEventPublic` reads `by_sectionKey` with a 16-row cap when canonical rows exist; it falls back to a full `landingImageAssets` scan only when that index query is empty, to preserve legacy rows without `sectionKey`. The admin list/health and fixed-slot compatibility projections collect the table to preserve duplicate resolution and complete admin state. No query or index changed in this refactor; production cardinality remains UNKNOWN, so no index is added speculatively.

Duplicate implementations: spaced copies excluded; otherwise alias composition of one live owner. Dead candidates: only paths proven in manifest.

### Kelola Admin

`/admin/admins` → `src/routes/admin_.admins.tsx` → local frontend form/selection state + reactive projection → typed adapters: auth → Superadmin frontend/backend; own password separate / admin_management (Superadmin) → convex/auth.ts → admins,adminAccess,adminSessions,adminInvites,adminAuditLogs.

Consumers: admin navigation/dashboard and domain consumers. Tests: management/access/invite/RBAC/session. Shared dependencies: session/access/nav/client/errors/UI; additional domain imports are inventoried below.

Dependencies: `@/lib/admin-auth`, `@/lib/admin-capabilities`, `@/lib/admin-access-state`, `@/lib/admin-management-state`, `@/lib/errors`, `@/components/admin/AdminLoginGate`, `@/components/admin/AdminNav`.

Duplicate implementations: spaced copies excluded; otherwise alias composition of one live owner. Dead candidates: only paths proven in manifest.

### Backup Center

`/admin/backup` → `src/routes/admin_.backup.tsx` (login/shell) → `src/features/admin/backup/BackupCenterPage.tsx` (error boundary, reactive status/counts/history, CSV and Sheets export UI) → backups.recordBackupExport, sheetsBackupActions.exportBackupToGoogleSheets, backups.getBackupCounts, sheetsBackup.getGoogleSheetsBackupStatus, backups.listBackupExports → `backup` capability on all direct queries/mutations; the Sheets action delegates through the guarded export query and history mutation → convex/backups.ts, convex/sheetsBackup.ts, convex/sheetsBackupActions.ts → backupExports and selected export datasets.

Consumers: admin navigation/dashboard and domain consumers. Tests: backup/CSV/Sheets. Shared dependencies: session/access/nav/client/errors/UI; additional domain imports are inventoried below.

Dependencies: `@/lib/errors`, `@/lib/admin-auth`, `@/lib/use-admin-mutation`, `@/components/admin/AdminLoginGate`, `@/components/admin/AdminNav`, `@/lib/admin-session-error`, `@/lib/member-admin`, `@/lib/backup-export`.

Duplicate implementations: spaced copies excluded; otherwise alias composition of one live owner. Dead candidates: only paths proven in manifest.

### Admin Inbox

`/admin/inbox` → `src/routes/admin_.inbox.tsx` (login, shell and page error boundary) → `src/features/admin/inbox/AdminInboxContent.tsx` (filter, reactive first page, pagination, mark-read/action state) → notifications.markAdminRead, notifications.listAdminMine → TOKEN; backend ownership / active admin ownership → `convex/notifications.ts` facade, `notificationModel.ts`, `notificationAdminOps.ts` → userNotifications,admins,adminAccess,profiles.

Consumers: admin navigation/dashboard and domain consumers. Tests: adminInboxLifecycle/operational notification. Shared dependencies: session/access/nav/client/errors/UI; additional domain imports are inventoried below.

Dependencies: `@/components/RouteErrorBoundary`, `@/components/admin/AdminLoginGate`, `@/components/admin/AdminNav`, `@/lib/admin-auth`, `@/lib/history-date`.

Duplicate implementations: spaced copies excluded; otherwise alias composition of one live owner. Dead candidates: only paths proven in manifest.

### Tournament Rooms

`/admin/tournaments/rooms` → `src/features/admin/tournaments/RoomManagementPage.tsx` → local frontend form/selection state + reactive projection → rooms.listRoomsWithCounts, tournaments.list, players.listPlayersByRoom → TOKEN; ADMIN writes / tournament_management → convex/rooms.ts, convex/players.ts, convex/tournaments.ts → rooms,players,tournaments,brackets,auditLogs,_storage.

Room feature owners: `src/features/admin/rooms/RoomSection.tsx` keeps the room selector, lifecycle actions, and stable exports; `components/RoomCreateForm.tsx`, `RoomEditSection.tsx`, `RoomMediaFields.tsx`, `RoomStatusCard.tsx`, and `RoomFormFields.tsx` own their respective workflows; `model/room-form-utils.ts` owns date serialization.

Consumers: member room/tournament/bracket/profile, Hermes operations. Tests: room binding/time/delete/image/IA. Shared dependencies: session/access/nav/client/errors/UI; additional domain imports are inventoried below.

Dependencies: `@/components/admin/AdminLoginGate`, `@/components/admin/AdminNav`, `@/components/ui/badge`, `@/components/ui/button`, `@/features/admin/rooms/RoomSection`, `@/lib/admin-auth`, `@/lib/rooms`, `@/lib/roomTime`, `@/lib/tournament-room-binding`.

Duplicate implementations: spaced copies excluded; otherwise alias composition of one live owner. Dead candidates: only paths proven in manifest.

### Tournament Legacy Tools

`/admin/tournaments/legacy-tools` → `src/features/admin/tournaments/LegacyRoomToolsPage.tsx` (room selection, reactive room/player reads, and cross-panel composition) → `src/features/admin/competitive/CompetitiveRoomWorkflow.ts` (selection/team preview and mutations) + `useLegacySplitWorkflow.ts` (role-based split, identity selection, assignment persistence and readiness projection) + `src/features/admin/players/LegacyRoomPlayerActions.ts` (player status, roster and substitution actions) → rooms.listRooms, teams.getTeamCatalogSettings, auth.getCurrentAdmin, players.listPlayersByRoom, players.getValidPlayerCountByRoom, competitive_selection.previewByRoom, competitive_selection.getSavedSelectionByRoom, competitive_selection.runSelectionByRoom, competitive_selection.resetSelectionByRoom, competitive_selection.overridePlayerSelection, competitive_selection.getBalancedTeamsByRoom, competitive_selection.getApplyPreviewByRoom, competitive_selection.generateBalancedTeamsByRoom, competitive_selection.resetBalancedTeamsByRoom, competitive_selection.applyBalancedTeamsToSplit → TOKEN; ADMIN writes / tournament_management → `convex/competitive_selection.ts` public API facade → `competitiveSelectionModel.ts`, `competitiveSelectionPreview.ts`, `competitiveSelectionStorage.ts`, `competitiveTeamApply.ts`, `competitiveTeamGeneration.ts`; rooms.ts,players.ts,brackets.ts,teams.ts → rooms,players,roomCompetitiveSelections,roomCompetitiveTeamGenerations,teamCatalog,brackets,auditLogs.

Consumers: member room/tournament/bracket/profile, Hermes operations. Tests: selection/team/admin buttons/slot/IA. Shared dependencies: session/access/nav/client/errors/UI; additional domain imports are inventoried below.

Dependencies: `@/components/room/RegisteredTeamsPanel`, `@/components/room/DuplicateReviewPanel`, `@/features/admin/shared/overview/AdminDashboardWidgets`, `@/components/RouteErrorBoundary`, `@/components/admin/AdminNav`, `@/components/admin/AdminLoginGate`, `@/components/admin/RosterLockBadge`, `@/features/admin/audit/AdminAuditLogPanel`, `@/features/admin/competitive/CompetitiveSelectionPanel`, `@/features/admin/competitive/CompetitiveTeamPanel`, `@/features/admin/dashboard/RoomHealthPanel`, `@/features/admin/players/ManualPlayerDialog`, `@/features/admin/players/PlayerRosterSection`, `@/features/admin/players/playerFallback`, `@/features/admin/rooms/RoomSection`, `@/features/admin/rooms/RoomStatsCards`, `@/features/admin/shared/AdminEmptyStates`, `@/features/admin/split/SplitResultSection`, `@/features/admin/competitive/types`, `@/lib/players`, `@/lib/player-status`, `@/lib/admin-session`, `@/lib/admin-auth`, `@/lib/use-admin-mutation`, `@/lib/audit-log`, `@/lib/team-splitter`, `@/lib/rooms`, `@/lib/errors`, `@/lib/branded-teams`, `@/lib/reset-teams`, `@/lib/regenerate-assignments`, `@/lib/derive-split-result`, `@/lib/roomTime`, `@/lib/brackets`, `@/features/admin/bracket/BracketAdminSection`.

Duplicate implementations: spaced copies excluded; otherwise alias composition of one live owner. Dead candidates: only paths proven in manifest.

## Discovered route tree

- `src/routes/admin.tsx`
- `src/routes/admin_.admins.tsx`
- `src/routes/admin_.analytics.tsx`
- `src/routes/admin_.announcements.tsx`
- `src/features/admin/backup/BackupCenterPage.tsx`
- `src/routes/admin_.badges.tsx`
- `src/routes/admin_.bracket-match.tsx`
- `src/routes/admin_.bracket.$roomCode.tsx`
- `src/routes/admin_.community-settings.tsx`
- `src/routes/admin_.community.tsx`
- `src/routes/admin_.database-member.tsx`
- `src/routes/admin_.distribution.tsx`
- `src/routes/admin_.hermes.tsx`
- `src/features/admin/inbox/AdminInboxContent.tsx`
- `src/routes/admin_.landing-assets.tsx`
- `src/routes/admin_.member-verification.tsx`
- `src/routes/admin_.merch.tsx`
- `src/routes/admin_.player-badges.tsx`
- `src/routes/admin_.review-approval.tsx`
- `src/routes/admin_.team-management.tsx`
- `src/routes/admin_.teams.tsx`
- `src/routes/admin_.tournaments.$tournamentId.tsx`
- `src/routes/admin_.tournaments.index.tsx`
- `src/routes/admin_.tournaments.legacy-tools.tsx`
- `src/routes/admin_.tournaments.legacy.tsx`
- `src/routes/admin_.tournaments.new.tsx`
- `src/routes/admin_.tournaments.rooms.tsx`
- `src/routes/admin_.tournaments.tsx`

Generated `routeTree.gen.ts` is authoritative for literal URLs. The architecture harness
requires every nav destination and every generated admin route to appear in route smoke;
it also rejects spaced-copy imports from the route graph. Notification deep links include
member-verification section/view/claimId queries; Rooms/legacy tools use room query
parameters; detail tab queries retain public URL contracts.

## Authentication and backend parity findings

The shared AdminShell now derives each section capability from `ADMIN_NAV_GROUPS` and blocks direct-route content without it; legacy aliases and nested section paths resolve to the canonical nav item. Dashboard has an explicit `dashboard` capability; regular admins need that grant while Superadmin bypass remains. Its three dashboard queries enforce `dashboard`. The nested Hermes overview waits for access and mounts only for `hermes_ops` on Dashboard and Legacy Room Tools. Analytics snapshot queries/mutations likewise enforce `analytics`; public map projections remain public.

The mutation inventory below still includes other sections whose endpoints accept ADMIN authentication without their section capability. A passing generic route test does not establish backend parity; close those domains individually with endpoint-level integration checks. Inbox intentionally uses active-admin ownership rather than a nav capability.

Database Member's 22 private import/list/detail/stats/export/audit/claim APIs now enforce member_database. Review Approval's six private moderation APIs enforce review_approval; Announcements' eight feature APIs enforce announcements, with action guards applied transitively. All 27 active Merch operations and three historical settings APIs now enforce merch;
four uncalled private Merch operations remain UNKNOWN. Member Verification's active
read/bulk/profile-update/invitation operations enforce member_review. The active Team
catalog toggle now enforces team_management; Tournament, competitive-selection, room,
and active player APIs now use capability-specific or shared-capability guards. The
uncalled `players.movePlayerToTeam` compatibility operation remains UNKNOWN with its
existing generic guard. Uncalled catalog sync and legacy bracket mutations still use
generic ADMIN authentication pending caller and compatibility audit. Sheets
export is guarded transitively; do not misclassify it or add duplicate authorization.
Inbox uses ownership rather than a section permission.

Styles: only admin-header-search selectors are exclusive to AdminNav. Shared page-shell.calm/soft controls/tokens are public/member consumers and stay shared. No demonstrated global admin/public selector leak.
