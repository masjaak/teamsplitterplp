# Implementation priorities

## Production release update — 2026-11-05

Canonical release commit: a315e6a. Convex is deployed to mellow-ermine-742; Vercel UI deployment dpl_2B58snnxpPgMyR3jrd5qPmqK3qmD is ready on pakloginpak.web.id. The active Hermes checkout remains dirty and its existing changes were preserved; the connected gateway loaded the reviewed worker changes without re-pairing.

Hygiene job 976a0270af0d remains active at 21:20 WIB in ENFORCE. Deterministic missing website records require a complete inventory and same-run fresh recheck but no universal 24-hour wait; other violation categories keep their established grace. A removal counts only after a successful WhatsApp acknowledgment and fresh group absence.

The existing Convex noon producer, Ngobrol JID, WhatsApp outbox, and Hermes worker are enabled. The legacy direct invitation path remains off. The first post-activation campaign is pending at 12:00 WIB on Nov 6.

Live metadata classified the two PAK LOGIN PAK candidates as a community container and an announcement group, not a Komun member chat. Komun remains unconfigured. The user confirmed INTERN LOG as the Guardian destination; destination verification is enabled, with the first scheduled report pending at 23:10 WIB.

Manual Approve and reversible member deactivation are deployed. No live approval, deactivation, invitation, kick, or report was manually triggered. Scheduled runtime effects remain pending.

## Production release update — 2026-11-05

Canonical release commit: a315e6a. Convex is deployed to mellow-ermine-742; Vercel UI deployment dpl_2B58snnxpPgMyR3jrd5qPmqK3qmD is ready on pakloginpak.web.id. The active Hermes checkout remains dirty and its existing changes were preserved; the connected gateway loaded the reviewed worker changes without re-pairing.

Hygiene job 976a0270af0d remains active at 21:20 WIB in ENFORCE. Deterministic missing website records now require a complete inventory and same-run fresh recheck but no universal 24-hour wait; other violation categories keep their established grace. Removal metrics require both a successful WhatsApp acknowledgment and fresh group absence.

The existing Convex noon producer, Ngobrol JID, WhatsApp outbox, and Hermes worker are enabled. The legacy direct invitation path remains off. The first post-activation campaign is pending at 12:00 WIB on Nov 6.

Live metadata classified the two PAK LOGIN PAK candidates as a community container and an announcement group, not a Komun member chat. Komun remains unconfigured. The user confirmed INTERN LOG as the Guardian destination; the destination verification flag is enabled, with the first scheduled report pending at 23:10 WIB.

Manual Approve and reversible member deactivation are deployed. No live approval, deactivation, invitation, kick, or report was manually triggered. Scheduled runtime effects remain pending.

This tracks the authorized recovery release. Preserve the existing WhatsApp session and gateway. The user authorized production deployment and the approved invitation workflow; Hygiene must remain enabled on its existing schedule.

## Recovery implementation status — 2026-11-05

The Convex and Admin UI implementation is in the canonical checkout. The three reviewed Hermes patches are integrated into the dirty active Hermes checkout and retained for review: [bridge/workers](HERMES-RUNTIME-RECOVERY.patch), [scheduler/repository worker](HERMES-CRON-NOOP.patch), and [active report worker](HERMES-WORKER-REPORT.patch). Existing uncommitted Hermes work was preserved. The connected gateway has not restarted, so its bridge process still has the pre-patch code loaded. The scheduler record and production flags remain unchanged. Redacted recovery snapshots are in `/private/tmp/plp-recovery-snapshot-20261105T0421Z.json` and `/private/tmp/plp-hermes-source-snapshot-20261105.json`.

Validation: Vitest **4,308/4,308 PASS**; TypeScript/API contract **PASS**; Vite production build **PASS**; env safety **PASS**; isolated Hermes Node tests **91/91 PASS**; integrated active-checkout Hermes Node tests **123/123 PASS**; Hermes Python report/scheduler tests **78/78 PASS**; `git diff --check` **PASS**. The latest release check passed typecheck, tests, build, and 49/49 browser routes, then stopped at the required release guard because the worktree is dirty. Rerun after committing the reviewed source.

| Workflow | Local status | Activation boundary |
| --- | --- | --- |
| Hygiene | IMPLEMENTED_LOCALLY and TESTED. `ENFORCE` derives from the existing explicit live config (`enabled`, `dry_run:false`, reconciliation writes on, exact Ngobrol JID). A complete inventory and deterministic phone/JID evidence are required; confirmed ineligibility follows the existing 24-hour sounding/grace policy. Unknown LIDs, tag-only mismatches, lookup failures, duplicates, and missing ledger writes are held. Current bot admin permission is rechecked before removal. | The 21:20 job remains enabled and unchanged. The corrected path is not ACTIVE_IN_PRODUCTION until Convex is deployed and the existing bridge is restarted once; the current gateway remains connected on its existing session. Parent-community/Komun removals are held. |
| Convex identity inventory and case ledger | IMPLEMENTED_LOCALLY; secret/runtime/config gated, bounded, group scoped, stale writes cannot overwrite newer case rows, and duplicate consolidation never deletes. Legacy flat rows are accepted but remain unscoped; their matching identities are held pending review. | Production function metadata lacks these functions. Deploy the backward-compatible schema/functions, then enable `PLP_HERMES_INVENTORY_ENABLED` for the exact verified Ngobrol JID. No legacy row is rewritten or deleted. |
| Need Review WhatsApp outbox | IMPLEMENTED_LOCALLY and TESTED with mocked delivery. The existing noon Convex campaign remains the sole producer and retains Inbox notifications. The worker revalidates eligibility and group absence, records the message ID, retries confirmed failures only, and holds unknown acknowledgments. | Not deployed or enabled. Production flags are unset; no invitation has been sent. The confirmed Ngobrol JID and current bot-admin health were read-only verified. |
| Ngobrol reconciliation | IMPLEMENTED_LOCALLY and TESTED with exact-group, complete-inventory, current-admin, duplicate, and write-ahead ledger guards. | No live reconciliation or kick executed. Activate after the Convex contract and bridge process are updated. |
| Komun reconciliation | Parent-community removal is held. A loopback-only read endpoint is implemented to discover participating-group JIDs and bot permissions without returning participant identities. | BLOCKED until the endpoint is loaded and the exact Komun group and removal permission are verified. |
| Manual Approve | IMPLEMENTED_LOCALLY; existing button stays visible, disabled with a reason until fresh group proof, eligibility attestation and completeness pass; existing backend transition is reused. | Production UI/source remains unchanged until deployment. |
| Member deactivation | IMPLEMENTED_LOCALLY; soft state, required reason, member_review permission, expectedUpdatedAt race guard, actor/timestamp audit, historical tournament preservation, registration/member guards, no auth deletion or WhatsApp action. | Production action not deployed or invoked. |
| Guardian reporting | IMPLEMENTED_LOCALLY and TESTED for bounded invitation, approval, deactivation, and per-group reconciliation metrics. Scheduled Ops reports are suppressed until the configured destination is verified; existing Admin Bridge event delivery remains under its `admin_bridge` gate. | “INTERN LOG 😁” is configured but its operations role is unverified. `guardian_destination_verified` remains false/unset; no new report was sent. |

`HERMES-CRON-NOOP.patch` changes a period job’s silent no-agent result from a false failure into a successful suppressed run. It does not convert script exceptions or nonzero exits into success. The Python regression test covers the scheduler transition; this source is integrated locally but the scheduler process has not been restarted.

## P0 — contain safety and repair contracts

1. **Preserve the live Hygiene job.** Its exact ID, enabled state, schedule, and next run were snapshotted. Keep the schedule unchanged; deploy the compatible backend contract before restarting the existing bridge. The repaired worker uses the current explicit enforcement configuration and holds only uncertain cases.
2. **Repair the worker/backend interface.** The missing `inspectWhatsAppData`, safe no-op `consolidateDeterministicDuplicates`, and per-group `syncMembershipHygieneCases` contracts are implemented locally. The first deploy attempt exposed pre-existing flat, unscoped hygiene rows; the schema accepts them without rewriting or deleting, and the reader returns their phones as held rather than assigning them to a group. New group-scoped writes remain validated; partial ledger acknowledgments hold every due action. Production function metadata confirmed the endpoints are not deployed yet.
3. **Keep identity and delivery gates explicit.** Deterministic phone/JID matching, current group metadata, participant admin checks, message-ID acknowledgments, idempotency, and the Admin Bridge destination gate are tested. The intended Guardian destination still needs confirmation.

Tests: failure-first contract tests, redacted diagnostics, authorization and capability tests, strict phone/LID tests, missing/ambiguous/duplicate identities, protected roles, flag-off replay, concurrency, 24-hour time boundaries, restart and kill-switch tests. No migration is assumed. If an additive ledger field is necessary, use optional schema fields and deploy compatible backend before consumers only after separate authorization. Roll back by restoring the last compatible code and leaving risky writes disabled; never re-pair WhatsApp or replay old queued actions as rollback.

## P1 — core operations

1. **Noon invitation.** Reuse `communityInviteCampaigns.runNoonInvitationJob` as the proposed single 05:00 UTC producer and its existing candidate/snapshot gates; retain website Inbox delivery. Extend its explicitly approved handoff to the existing Hermes/Baileys adapter rather than enabling the old local cron. Define the actual target group/JID and approval prerequisites first. Use a stable per-member + target + campaign-generation/channel idempotency key, durable attempt history, bounded batch/rate limits, lease/restart handling, message-ID acknowledgment, bounded exponential backoff and permanent-failure visibility. Revalidate status and actual group presence before sending. Default policy: send once to newly eligible, not-yet-invited members; retry confirmed failed attempts with backoff; never retry an unknown send blindly. A resend after a cooldown requires separate, explicit policy and acknowledgment-aware history.
2. **Independent two-group reconciliation.** Implement the classification and transition table in [MEMBER-RECONCILIATION-PLAN.md](MEMBER-RECONCILIATION-PLAN.md), preserving existing grace and ledger components only where safe. Do not equate parent-community removal with a Komun group action. Start with dry-run and reviewed aggregate previews; no automatic removal from missing website records.
3. **Manual approval.** Preserve `profiles.approveMemberVerificationProfile`, `applyMemberVerificationAction`, claim approval and `syncJoined`; show the actual admission reason when `canApprove=false`. Verify authenticated production behavior before diagnosing a removed UI. Add admission, concurrency and reactive-readback tests.
4. **Member deactivation.** Local implementation uses a reversible website status, required reason, server capability, expected-updatedAt race guard and actor/time audit. The UI shows the access and history impact; no group or auth operation is coupled. Verify every remaining active-member read path before activation. Permanent erasure remains a separate authorization.

Tests: candidate gates for banned/rejected/invalid/duplicate/already joined, human approval, cross-channel idempotency, lost acknowledgment, retry exhaustion, 10-member cap and rate, concurrent producer/worker restart, permission denial, status races, profile/audit atomicity and historical readback. Any new persistence fields are optional and additive; migrate only if a proven read path needs it. Roll back consumers before backend fields, keep old queue records readable, stop new producers under approval, and retain attempts/audit for reconciliation.

## P2 — reporting and observability

Local `convex/hermesOpsAnalytics.ts` and `plp_report_worker.py` add bounded invitation/approval/deactivation/reconciliation ledger metrics with explicit unavailable states. Empty weekly no-agent output is handled by the separate scheduler patch. Scheduled report egress is held until the Guardian destination is explicitly verified; existing Admin Bridge events remain under their separate feature gate. Audit the 94 retained terminal failures before any disposition. Tests cover source metrics, no-op, missing ledgers, feature-off, batch and restart behavior.

## P3 — optimization

Only after safe operations are verified: bounded/paginated identity indexes, dashboard visibility for job freshness, oldest queue age and terminal errors, optional health reports and historical analytics. Measure profile cardinality before replacing the existing 500-profile campaign duplicate scan or 5,000-profile onboarding lookup. Add a migration only if measurement and a versioned read path justify it.

## Acceptance and deployment boundary

Local unit/integration tests must pass with synthetic members and mocked external adapters; then perform an anonymized production read-only dry run that proves group identity, role, sources, candidate classifications, backlog and no side effects. Separate explicit approval is required for any production code deployment, setting/schedule change, live invitation, approval, group message, member deletion or kick. A live acceptance plan must name one approved test identity, expected output, observer, idempotency key, stop conditions and rollback. Never claim full functionality from compilation, scheduler registration or a mocked test alone.

## Safe activation sequence

1. Deploy the additive Convex schema/functions to `mellow-ermine-742`; set `PLP_HERMES_INVENTORY_ENABLED=true` after verifying the functions and existing Hermes secret.
2. Keep job `976a0270af0d` enabled at 21:20 WIB. Restart only the existing Hermes gateway through its installed service manager, preserve the session, and verify the new bridge health and unchanged job record.
3. Before the next noon campaign, set `PLP_WHATSAPP_INVITATIONS_ENABLED=true`, `PLP_WHATSAPP_INVITATION_GROUP_JID=120363404273588697@g.us`, and Hermes `whatsapp_outbox_enabled=true` with the same target. Keep the legacy invitation job disabled. Record the message-ID acknowledgment as `SENT`, record `DELIVERED` only from a Baileys delivery receipt, and infer group `JOIN` only from participant presence. Do not use an arbitrary test recipient.
4. Use the loopback participating-group endpoint to discover Komun. Enable only a uniquely identified group after bot admin and group-only removal permissions are confirmed.
5. Keep Guardian delivery gated until the owner confirms whether `INTERN LOG 😁` is the intended operations destination. Do not replay terminal failures.

Rollback: keep the Hygiene schedule enabled. If an issue appears, hold only the affected ambiguous cases and use the existing service manager to restore the last compatible safety-compliant worker without re-pairing or starting another gateway. Leave invitation attempts and case/audit rows intact; never retry unknown deliveries. Revert Convex consumers before considering additive schema cleanup.
