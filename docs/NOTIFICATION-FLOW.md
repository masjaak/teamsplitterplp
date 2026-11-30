# Admin → member notification flow

## Release C takeover — 2026-11-30

This Admin layout batch changes no notification trigger, recipient, deduplication,
cron or VAPID setting and sends no test broadcast. Tim and Moderasi Review retain
their existing server operations. Actual Inbox/device acceptance remains NOT RUN;
new event-notification coverage remains IN PROGRESS in `RELEASE-C-TRACKER.md`.
The isolated next Admin batch adds a broadcast review modal and preserves the
existing retry key/self-test separation. It is not integrated/deployed; tests are
mocked. No real broadcast, Inbox batch, native push, cron or WhatsApp test was sent.

This is a code audit of `production/plp-canonical` from 2026-11-29. Every check here is local
(convex-test in-memory). No real notification, push or WhatsApp was sent, and no DEV/PROD
backend was called.

## Shared model (`convex/notificationModel.ts`)

Each notification moves through these states:
- **Inbox row** (`userNotifications`): created with `pushDeliveryStatus: "queued"`.
- **Push**: `notificationActions.deliverNotification` is scheduled only when
  `isNotificationOperationEnabled()` (verified production side effects, or a controlled
  local test).
- **Read**: `markRead` sets `readAt`.
- **Expiry**: rows expire at `expiresAt`, or after the default retention.

How `createNotification` decides:
- It resolves the recipient through `resolveCanonicalNotificationOwner`. Exactly one profile
  must exist for the clerkUserId; otherwise it throws "Penerima notifikasi tidak valid."
- `canReceiveNotification(profile, type)` must pass.
- `dedupeKey` per recipient makes a retry return the existing row (`created: false`).

Member-side guards:
- `listMine`, `getMineDetail` and `markRead` all go through `requireInboxOwner`: a Clerk
  identity with exactly one active, non-rejected, non-blocked profile.
- Rendering: `/inbox` (`src/routes/inbox.tsx`), `/inbox/$notificationId`, and the unread
  badge (`notifications:unreadSummary` in MobileShell and Home).

When side effects are off (staging, or production without verified side effects):
- Member-wide announcements are rejected before any write. No partial Inbox rows are created.
- Single-recipient Inbox rows still write; only push scheduling is skipped.
- `PLP_CRON_MODE` is not involved. This session did not change it.

## Paths

| Path | Mutation / action → guard | Targeting | Inbox → push | Status |
|---|---|---|---|---|
| Admin Announcements → "Kirim ke semua member" | `pushActions.sendPushToAllMembers` → `notifications._internalCreateAnnouncement` → `requireAdminCapability("announcements")` + `isNotificationOperationEnabled` | Profiles passing `canReceiveAnnouncementNotification` (verified / pending / needs_review, active, not blocked) **with one unambiguous profile** | One row per recipient (`announcement:<id>` dedupe), idempotent by `idempotencyKey`; push is scheduled per row | **FIXED LOCAL**, see bug below |
| Admin test notification | `notifications.createAdminTestNotification` → admin session | One chosen recipient | One row, push if enabled | WORKING (stage1 tests) |
| Member review notification (Verifikasi member) | `sendReviewNotificationImpl` → `member_review` | Selected `needs_review` profiles; skips `ambiguous_identity` and `missing_identity` | One row per profile (`member-review:<op>:<profile>`) | WORKING (already skips ambiguous owners) |
| Join-claim confirm / reject / approve | `communityInviteJoinClaims.*` → `member_review` | The claim's member | Verification row | WORKING (single recipient) |
| Squad approve / reject | `tournamentSquads.review` → `tournament_management`; pending → approved/rejected (`nextSquadStatus` rejects others) | **Captain only**, eligible owner | One row, `open_room` → `/room/<code>`, dedupe `squad-review:<squad>:<status>:<reviewedAt>` | TESTED LOCALLY (`tournamentSquads.integration.test.ts`) |
| Tournament participant selected | `tournaments.lockRoster` → `tournament_management`; roster pending/review → locked (idempotent repeat returns early, no rows) | Each eligible main-quota player with a profile; waitlist excluded | One row each, `open_room`, dedupe `tournament-selected:<tournament>:<profile>` | TESTED LOCALLY (`tournamentParticipationMode.test.ts`) |
| Room participation decision | `players.markPlayerValid` → `tournament_management`; valid ⇄ excluded, only on a real change | The player's linked member (guests skipped) | One row, `open_room`, dedupe `room-player:<player>:<state>:<at>` | TESTED LOCALLY (`roomPlayerDecisionNotification.test.ts`) |
| Community invite campaign | `communityInviteCampaignDelivery` (admin queues; delivery is batch) | Campaign recipients; skips missing or ambiguous owners | Rows per recipient; push queued | WORKING, but delivery needs the explicit admin queue action. Not run here (no replay) |
| Admin operational notifications | `notificationAdminOps.createAdminOperationalNotifications` | Admins (admin Inbox), not members | — | Out of scope (admin → admin) |

## Bug fixed: one ambiguous profile blocked every announcement

- **Symptom:** if any eligible member had two profile rows with the same clerkUserId,
  `createNotification` threw "Penerima notifikasi tidak valid." inside the loop. That aborted
  the whole mutation, so no member received the announcement.
- **Fix (`convex/notificationAnnouncement.ts`):** before the announcement is written, eligible
  recipients are filtered to owners with exactly one profile for the trimmed clerkUserId.
  - The count runs over all profiles already collected in memory, so there are no per-member
    queries.
  - This is the same rule as `resolveCanonicalNotificationOwner` and matches the existing
    campaign and member-review paths.
  - Such a member cannot open an Inbox anyway (`requireInboxOwner`).
- **Tests:**
  - `convex/integration/announcementDelivery.test.ts`: target receives, rejected non-target
    gets no row and is denied Inbox access, duplicate owner skipped, retry deduplicated.
  - Existing `convex/integration/notifications.stage1.test.ts` (idempotency, link
    validation).
  - Existing `convex/stagingSafety.integration.test.ts` (staging blocks before any write;
    production writes the Inbox with crons off).
- **Deploy:** the plp-runtime bundle (`supabase/functions/plp-runtime`) runs the convex code,
  so it needs a runtime rebuild and deploy. No schema change.

## Squad review → captain Inbox (2026-11-29; narrowed from roster to captain per owner spec)

`tournamentSquads.review` → `requireAdminCapability("tournament_management")`. After the
approve/reject transition and audit, `notifySquadRoster` (`convex/tournament_squad_handlers.ts`)
writes one `verification` Inbox row per distinct roster member (captain, players, substitutes):
- Approve: title "Squad disetujui", body "Squad <nama> disetujui untuk <turnamen>."
- Reject: title "Squad ditolak", body "Squad <nama> ditolak untuk <turnamen>. Alasan: <alasan>".
- Dedupe key: `squad-review:<squadId>:<status>:<reviewedAt>`. A retry of the same review is
  deduplicated. A later re-review after a captain edit is a new decision and notifies again.
- Ambiguous or ineligible owners (blocked, inactive, duplicate profile) are skipped. A
  notification error never fails the review.
- Push only through `createNotification` (`isNotificationOperationEnabled`).
- Test: `convex/tournamentSquads.integration.test.ts` "notifies the reviewed squad's roster".
  It checks that the target roster receives, a blocked member and other squads do not, the
  reject reason is included, a repeated approve is rejected without new rows, and the member
  sees it in `listMine`.
- Deploy: plp-runtime.

## Gaps: admin events with no member notification (not added)

| Admin event | Today | Recommendation |
|---|---|---|
| Tournament participant removed | No message | Not added; removal goes through substitution, which has its own audit |
| Room registration decisions | Added (row above) | — |
| Merch order status changes | No message | **No transition exists**: orders are only ever `submitted` (no admin status mutation). Not invented. Product availability changes are catalog-wide (would be a broadcast) |

Not verified: authenticated DEV/production Inbox rendering, device push, and whether
production data actually contains duplicate clerkUserId profiles. The fix is safe either
way.

## Shared helper (2026-11-29)
`notifyMemberProfile` (`convex/notificationModel.ts`): resolves the canonical owner (duplicate-profile safe),
checks `canReceiveNotification(…, "verification")`, creates one row; any failure returns false and never undoes
the admin write. All three decision triggers above use it. Real Inbox/push delivery: NOT VERIFIED (synthetic tests only).
