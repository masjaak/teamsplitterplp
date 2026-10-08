# Announcements admin contract

## Route and ownership

`/admin/announcements` is the only route; the generated route graph has no alias.
The 36-line route owns token/focus admission and composes `AdminShell` plus
`AnnouncementsPanel`. Navigation, capability registry and shared shell all use
`announcements`. The Panel (422 lines) owns composer/audience/history queries, upload
preview and independent self-test/broadcast retry keys. Keyed `AnnouncementHistoryItem`
(210 lines) owns lazy detail fetch, local retry, stale-result cancellation and deletion.
`types.ts` is 67 lines. No frontend extraction is warranted by size or responsibility.

## Dependency packet

| Flow | Frontend owner/API | Backend owner and guard |
| --- | --- | --- |
| Audience and history | Panel reactive queries: `push.getAnnouncementAudienceStats`, `push.listAnnouncementHistory` | `push.ts`; both directly require `announcements` |
| Image upload | Panel upload URL mutation, one-shot URL query, local preview/storage ID | `push.ts`; both endpoints require `announcements` and validate stored image MIME/size |
| Self-test | Panel reconciles current device and holds its idempotency key | `pushActions.sendAdminTestPushToSelf` calls `notifications._internalCreateAdminTestNotification`, which checks `announcements` |
| Broadcast | Panel confirmation and independent idempotency key | `pushActions.sendPushToAllMembers` calls `notifications._internalCreateAnnouncement`, which checks `announcements` |
| Delivery details | Keyed history row fetches only while expanded | `push.listDeliveriesForAnnouncement` requires `announcements` |
| Delete history | Keyed history row confirms and tracks local busy state | `push.deleteAnnouncement` requires `announcements`; removes its delivery audit rows |

The `convex/push.ts` facade retains all 26 registrations and public names (678 lines).
Plain helpers are split among `pushSubscriptionModel` (76), `pushAudience` (89), and
`pushAnnouncementQueries` (248); `pushActions.ts` owns Node action orchestration (397).
The shared `convex/notifications.ts` facade is now 673 lines and retains all 22 registered
query/mutation names. Validation, owner projection, and creation rules live in
`notificationModel.ts` (479 lines); admin lifecycle helpers live in
`notificationAdminOps.ts` (348 lines); announcement creation lives in
`notificationAnnouncement.ts` (111 lines). The facade remains the stable
`api.notifications.*` path for Inbox, profile moderation, community invitations, and
delivery actions. The helper modules register no Convex endpoints.

## Data access and consumers

Tables: `pushAnnouncements`, `pushSubscriptions`, `profiles`, `userNotifications`,
`notificationDeliveries`, `announcementDeliveries`, `_storage`, and `rooms` for stale room
link projection.

- Admin history uses `pushAnnouncements.by_sentAt`, capped at 50 rows.
- Idempotency lookup uses `pushAnnouncements.by_idempotencyKey`.
- Inbox recipient rows use `userNotifications.by_sourceType_sourceReference`.
- Delivery history uses `notificationDeliveries.by_announcement`; old rows recover through
  `by_notification`. Legacy audit cleanup uses `announcementDeliveries.by_announcement`.
- Audience census reads all `profiles` and `pushSubscriptions`; send creation also collects
  both tables. Delivery member-name lookup collects `profiles`; public latest projection
  collects `rooms`. These are current cardinality choices; no index is proposed without
  measured evidence.

Public/member consumers include HomeTab, MobileShell's latest announcement popup, Inbox and
notification detail, plus service-worker display/click handling. Preserve the public
`push.listLatestAnnouncements` path and notification payload semantics.

## Proven behavior issue and limits

On duplicate broadcast idempotency keys, `_internalCreateAnnouncement` returns the existing
announcement and correctly creates no second Inbox batch, but omits `activeDeviceCount`.
`sendPushToAllMembers` reads that field into `pushRecipients` and `subscriptionsFound`, which
the Panel displays. A retry after an uncertain network result can therefore return missing
device counts. Existing integration coverage proves duplicate writes are avoided but does
not assert those response fields. Record this as an active behavior defect for the
post-architecture behavior phase; do not combine its fix with structural movement.
Production occurrence is UNKNOWN.

`AdminAnnouncementsSection.tsx` is a separate portal-maintenance editor, not a competing
broadcast implementation. No runtime caller or route exists. A copy test reads the source,
and a dashboard test asserts it is not rendered. Its code is `UNREACHABLE`; operational
ownership of the portal toggle and copy contract is `UNKNOWN`. Retain it until that
ownership is resolved; do not infer that the portal behavior itself is retired.

The full local route smoke passed every covered public/admin route except the four existing
`/auth-callback` and `/app-launch` Clerk localhost-origin failures. Announcements itself
hydrated cleanly. The focused notification suite passed **23 files / 178 tests** at HEAD
`e5d6d84`. Production status remains UNKNOWN; no authenticated production broadcast,
upload or refresh proof was performed.
