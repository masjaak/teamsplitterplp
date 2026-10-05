# Dead-code manifest

Baseline 76aa9b9; coordinator reviewed read-only specialist evidence. Removal authorized only after baseline gates.

Each duplicate has a canonical counterpart, no static/dynamic callers, no generated route/API entry, no package/cron/runtime/test/release/build/fallback/asset reference. TanStack explicitly ignores spaced copies; Convex bundler rejects paths with spaces. Duplicate test filenames are undiscovered by Vitest. The Convex test glob is lazy and no API call selects these modules. Differing test cases were compared with canonical coverage. Most entered merge b9994dd (2026-08-14); earlier duplicate removal d303246 establishes prior accidental-copy history.

| Path | Classification | Evidence | Callers | Route reachability | Decision |
| --- | --- | --- | --- | --- | --- |
| `convex/communityInviteCampaigns.test 2.ts` | LEGACY_SUPERSEDED | Older differing copy; coverage retained; canonical `convex/communityInviteCampaigns.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `convex/communityInvitePolicy.stage42.test 2.ts` | LEGACY_SUPERSEDED | Older differing copy; coverage retained; canonical `convex/communityInvitePolicy.stage42.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `convex/communityInvites 2.ts` | LEGACY_SUPERSEDED | Older differing copy; coverage retained; canonical `convex/communityInvites.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `convex/schema 2.ts` | LEGACY_SUPERSEDED | Older differing copy; coverage retained; canonical `convex/schema.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `convex/tournament_management.test 2.ts` | LEGACY_SUPERSEDED | Older differing copy; coverage retained; canonical `convex/tournament_management.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/components/AttendanceCheckInCard 2.tsx` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/components/AttendanceCheckInCard.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/components/bracket/BracketBoardView 2.tsx` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/components/bracket/BracketBoardView.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/components/distribution-map/DatasetInfoCard 2.tsx` | LEGACY_SUPERSEDED | Older differing copy; coverage retained; canonical `src/components/distribution-map/DatasetInfoCard.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/components/distribution-map/DistributionMap 2.tsx` | LEGACY_SUPERSEDED | Older differing copy; coverage retained; canonical `src/components/distribution-map/DistributionMap.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/components/distribution-map/LegendTable 2.tsx` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/components/distribution-map/LegendTable.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/components/ui/soft-select 2.tsx` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/components/ui/soft-select.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/components/ui/team-badge 2.tsx` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/components/ui/team-badge.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/data/merch.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/data/merch.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/features/admin/bracket/BracketAdminSection 2.tsx` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/features/admin/bracket/BracketAdminSection.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/features/admin/member-verification/CommunityInviteNeedsReviewTools 2.tsx` | LEGACY_SUPERSEDED | Older differing copy; coverage retained; canonical `src/features/admin/member-verification/CommunityInviteNeedsReviewTools.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/features/admin/shared/AdminEmptyStates 2.tsx` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/features/admin/shared/AdminEmptyStates.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/features/admin/split/SplitControls 2.tsx` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/features/admin/split/SplitControls.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/features/admin/split/SplitResultSection 2.tsx` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/features/admin/split/SplitResultSection.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/features/merch/MerchModalErrorBoundary 2.tsx` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/features/merch/MerchModalErrorBoundary.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/features/merch/MerchPage 2.tsx` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/features/merch/MerchPage.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/features/merch/merchQuickViewContract.test 2.tsx` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/features/merch/merchQuickViewContract.test.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/features/upcoming-events/upcomingImageLoading 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/features/upcoming-events/upcomingImageLoading.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/features/upcoming-events/upcomingImageLoading.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/features/upcoming-events/upcomingImageLoading.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/analytics-dedupe 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/analytics-dedupe.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/announcement-delivery-display.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/announcement-delivery-display.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/announcement-delivery-summary.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/announcement-delivery-summary.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/announcement-image.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/announcement-image.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/audit-log-format 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/audit-log-format.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/audit-log-format.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/audit-log-format.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/authz-policy 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/authz-policy.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/auto-assign-team-slots.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/auto-assign-team-slots.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/bracket-node-view 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/bracket-node-view.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/bracket-pairs 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/bracket-pairs.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/competition-admin-ia.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/competition-admin-ia.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/complete-profile-mode 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/complete-profile-mode.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/distribution-map-drilldown-recovery.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/distribution-map-drilldown-recovery.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/distribution-snapshot-lifecycle-ui.test 2.ts` | LEGACY_SUPERSEDED | Older differing copy; coverage retained; canonical `src/lib/distribution-snapshot-lifecycle-ui.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/distribution-snapshots.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/distribution-snapshots.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/duplicate-detection 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/duplicate-detection.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/member-admin 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/member-admin.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/member-import.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/member-import.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/member-match.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/member-match.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/members-navigation.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/members-navigation.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/mood 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/mood.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/mood.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/mood.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/notification-inbox-ui.test 2.ts` | LEGACY_SUPERSEDED | Older differing copy; coverage retained; canonical `src/lib/notification-inbox-ui.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/player-display 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/player-display.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/portal-admin-copy.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/portal-admin-copy.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/profile-route-ui.test 2.ts` | LEGACY_SUPERSEDED | Older differing copy; coverage retained; canonical `src/lib/profile-route-ui.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/public-review-admin 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/public-review-admin.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/public-review-admin.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/public-review-admin.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/publicReviewRoles 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/publicReviewRoles.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/pwa-launch.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/pwa-launch.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/room-health-check 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/room-health-check.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/root-auth-boot-ui.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/root-auth-boot-ui.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/root-hydration-state.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/root-hydration-state.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/root-public-error-boundary.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/root-public-error-boundary.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/stable-routes.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/stable-routes.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/tournament-management-ui.test 2.ts` | LEGACY_SUPERSEDED | Older differing copy; coverage retained; canonical `src/lib/tournament-management-ui.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/lib/whatsapp-number.test 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/lib/whatsapp-number.test.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/routes/admin_.backup 2.tsx` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/routes/admin_.backup.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/routes/admin_.review-approval 2.tsx` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/routes/admin_.review-approval.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/routes/admin_.team-management 2.tsx` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/routes/admin_.team-management.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/routes/distribution-map 2.tsx` | LEGACY_SUPERSEDED | Older differing copy; coverage retained; canonical `src/routes/distribution-map.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/routes/history 2.tsx` | LEGACY_SUPERSEDED | Older differing copy; coverage retained; canonical `src/routes/history.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/routes/home 2.tsx` | LEGACY_SUPERSEDED | Older differing copy; coverage retained; canonical `src/routes/home.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/routes/inbox_.$notificationId 2.tsx` | LEGACY_SUPERSEDED | Older differing copy; coverage retained; canonical `src/routes/inbox_.$notificationId.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/routes/members 2.tsx` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/routes/members.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/routes/merch 2.tsx` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/routes/merch.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/routes/merch.$slug 2.tsx` | LEGACY_SUPERSEDED | Older differing copy; coverage retained; canonical `src/routes/merch.$slug.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/routes/merch.checkout 2.tsx` | LEGACY_SUPERSEDED | Older differing copy; coverage retained; canonical `src/routes/merch.checkout.tsx`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `src/services/indonesia-regencies 2.ts` | LEGACY_SUPERSEDED | Byte-identical; canonical `src/services/indonesia-regencies.ts`; ten checks above | None | Excluded/not a route | REMOVE after baseline |
| `tmp/click-test-prod.mjs` | TEST_ONLY / UNKNOWN operational use | Standalone manual merch diagnostic; history 5c7d65f; no proof of retired use | Manual CLI entrypoint | Not a route | RETAIN |
| `tmp/click-test-prod2.mjs` | TEST_ONLY / UNKNOWN operational use | Standalone manual merch diagnostic; history 5c7d65f; no proof of retired use | Manual CLI entrypoint | Not a route | RETAIN |
| `tmp/click-test-prod3.mjs` | TEST_ONLY / UNKNOWN operational use | Standalone manual merch diagnostic; history 5c7d65f; no proof of retired use | Manual CLI entrypoint | Not a route | RETAIN |
| `tmp/click-test-prod4.mjs` | TEST_ONLY / UNKNOWN operational use | Standalone manual merch diagnostic; history 5c7d65f; no proof of retired use | Manual CLI entrypoint | Not a route | RETAIN |
| `tmp/click-test-prod5.mjs` | TEST_ONLY / UNKNOWN operational use | Standalone manual merch diagnostic; history 5c7d65f; no proof of retired use | Manual CLI entrypoint | Not a route | RETAIN |
