# Guardian reporting plan

## Production release update — 2026-11-05

The user confirmed the current destination, INTERN LOG (120363429136855480@g.us), for operational reports. The live config and connected bridge now report guardian_destination_verified=true. Scheduled reports use only available canonical metrics and suppress empty output; technical traces remain in logs. The first post-release scheduled report has not run yet.

Invitation metrics distinguish send acknowledgment (SENT) from a Baileys delivery receipt (DELIVERED). Neither status is treated as a group JOIN; group participation comes from a fresh participant snapshot.

## Production release update — 2026-11-05

The user confirmed the current destination, INTERN LOG (120363429136855480@g.us), for operational reports. The live config and connected bridge now report guardian_destination_verified=true. Scheduled reports use only available canonical metrics and suppress empty output; technical traces remain in logs. The first post-release scheduled report has not run yet.

Invitation metrics distinguish send acknowledgment (SENT) from a Baileys delivery receipt (DELIVERED). Neither status is treated as a group JOIN; group participation comes from a fresh participant snapshot.

## Observed behavior

At the 2026-11-04 audit, production `admin_bridge` was enabled. The bridge reported configured and connected, and the outbound-event ledger included recent delivered member-review and profile-update events. The 200 newest event sample contained 19 such events created within seven days; they may have been batched. At the same snapshot there were zero pending, processing or retry rows, 94 retained terminal failures and 61 suppressed rows. Those latter counts cover retained history, not just seven days.

The local report ledger for the inspected 2026-10-28–11-04 window showed community summaries with confirmed message IDs, eight noon ops runs deliberately marked `SKIP_SEND_MIDDAY_DISABLED`, seven daily ops runs marked `SKIP_SEND_EMPTY`, and one weekly ops empty skip. Cleanup nevertheless failed repeatedly. A separate onboarding ledger marked the 11-04 21:20 `nightly_cleanup` report `SENT` with a WhatsApp message ID; its content was not inspected. `plp_report_worker.ops_signals` draws from onboarding/join/assistant metrics and does not include the observed cleanup failure, so an empty daily digest cannot prove healthy operations. The weekly scheduler treated its no-deliverable result as failure and retried. We did not inspect private group history; the exact cause of every message the user describes as log spam is unknown.

The report worker's configured Guardian JID `120363429136855480@g.us` resolved to a group titled `INTERN LOG 😁` with 12 participants. The Hermes configuration has the same JID and the WhatsApp adapter maps it into the bridge environment; the running process environment was not inspected. This does not establish that the group is the intended Guardian destination. Verify the approved JID mapping explicitly before changing routing.

## Existing transport contract

The canonical path is Convex event → `hermesOutboundEvents` → existing `plp_ops_bridge` poll and optional batch → `guardian_delivery` final gate → existing Baileys bridge → acknowledgment → event ledger. The producer deduplicates by key and suppresses newly created admin events when the feature is off. The worker uses a 90-second lease, bounded batches, a six-attempt limit and backoff. The final gate checks `admin_bridge` and fails closed if state is unavailable. A valid WhatsApp message ID is required for the worker to acknowledge delivery.

One gap remains: the backend claim path filters the tournament flag but does not suppress pre-existing pending/retry Admin Bridge rows when `admin_bridge` is off. The worker treats an off-gate skip as a failed delivery, so a retry may be sent if the flag is re-enabled before it becomes terminal. Fix this at the shared claim/transition boundary and test off → pending → re-enable, flag-unavailable, in-flight and restart cases. Never replay historical terminal failures without an explicit operational decision.

## Proposed format and routing

Send only a meaningful scheduled digest, actionable items or critical alerts to Guardian. Put heartbeat, polling, retry trace and routine success details in structured logs or an internal ledger. Keep the Ngobrol conversation summary separate from operational reporting. Suppress an empty report and deduplicate equivalent state; an empty period is a successful no-op, not a retryable failure.

```text
PLP INTERN — DAILY OPERATIONS
Period: <start–end, WIB>
Members reviewed: <confirmed count or unavailable>
Approved: <automatic count> automatic; <manual count> manual
Need Review pending: <current confirmed count or unavailable>
Invitations: <accepted sends> sent; <receipt-confirmed> delivered; <failed/unknown>
Ngobrol: <confirmed reconciliation result or unavailable>
Komun: <confirmed reconciliation result or unavailable>
Invalid identity candidates: <confirmed count>; kicks: <completed> / <blocked>
Critical errors: <only confirmed incidents>
Admin action: <only actionable cases with a safe admin link>
```

Do not substitute campaign Inbox creation for WhatsApp delivery, treat a Baileys send result as a delivery receipt, infer group joins from a delivered message, infer current backlog from event subtraction, or turn unavailable metrics into zero. Record `SENT` from the send acknowledgment, `DELIVERED` only from a Baileys delivery receipt, and group participation only from a fresh participant snapshot. Define event timestamps, period bounds, source of truth, capped-query indicators and success criteria for each metric. Minimize personal information; group reports should contain aggregates or safe admin links.

Use the existing 23:10 WIB daily slot as the initial proposed digest schedule, plus debounced critical alerts when needed. Preserve 12:10 as a separate reminder trigger until its behavior is explicitly reviewed; do not send an additional routine noon digest by default. Keep the existing Monday weekly slot only after an empty outcome becomes a non-error and overlapping summary periods are understood. No report was sent by this audit.

Local reporting aggregates invitation attempt/ack statuses, manual vs Intern approval audit rows, current Need Review counts, membership deactivations, and per-group hygiene case ledger states with explicit availability flags and bounded reads. Ngobrol uses the user-confirmed JID; Komun remains unavailable until its JID is verified. The active standalone report worker and dedicated `/guardian/send` route suppress scheduled Ops reports unless `guardian_destination_verified=true` and the configured JID matches. Existing Admin Bridge event delivery remains controlled by its separate `admin_bridge` master gate. The destination flag remains false/unset because “INTERN LOG 😁” has not been confirmed as the operations group. The 94 old terminal failures are not replayed.

## Verification

Test event producers, feature-off suppression without replay, lease expiry, duplicate keys, batch acknowledgments, failure backoff/terminal state, unknown delivery, empty reports, missing metrics, cleanup-failure inclusion, report period boundaries and no technical-log leakage. Dry-run against synthetic aggregates; any live acceptance message requires separate approval.
