# Approval and member lifecycle

## Production release update — 2026-11-05

The Admin Member Management UI and backend are deployed. Approve reuses the canonical guarded member-verification transition. The member action is reversible website-membership deactivation with a required reason and audit actor/time; it does not erase member data, delete Clerk identities, or remove WhatsApp participants. No live member was approved or deactivated for verification.

## Production release update — 2026-11-05

The Admin Member Management UI and backend are deployed. Approve reuses the canonical guarded member-verification transition. The member action is reversible website-membership deactivation with a required reason and audit actor/time; it does not erase member data, delete Clerk identities, or remove WhatsApp participants. No live member was approved or deactivated for verification.

Audit snapshot: 2026-11-04. This document specifies proposed work; no member state was changed.

## Manual and bot approval

The Approve action is present in `src/features/admin/member-verification/VerificationProfileCards.tsx` for pending and needs-review rows when `row.canApprove` is true. `memberVerificationState.ts` fails closed if the server projection lacks that boolean. The action hook calls the deployed `profiles:approveMemberVerificationProfile` mutation. A particular production admin session or row was not inspected; reachability and any specific complaint remain `NOT VERIFIED`.

Local UI changes keep Approve visible but disabled with the server’s reason. The server projection and shared mutation now also require eligibility attestation and fresh (<24-hour), Ngobrol-specific Hermes presence proof. The `syncJoined` path records presence for unknown eligibility without auto-approving; an admin must still use the same guarded transition after eligibility is confirmed.

`convex/profiles.ts` requires the `member_review` capability and delegates to `convex/lib/profileVerificationActions.ts:applyMemberVerificationAction`. That transaction checks the current state, submission completeness, verified Hermes group-presence proof and duplicate state change, patches the profile, and records actor label, timestamp and before/after status in `profileVerificationAuditLogs`. The confirmed-join-claim approval path uses this same transition and adds claim-scoped idempotency. `hermesOnboarding._syncJoined` also records presence proof and uses the same transition; WhatsApp join approval and website member approval are not identical events.

Do not make the UI bypass the proof requirement. Show the missing reason and a safe review/reconciliation action, then display Approve when the server returns `canApprove`. Verify current-role capability, loading and error states, duplicate clicks and reactive readback. Review the source's allowance for a complete pending/needs-review profile with **unknown eligibility** after observed group presence, the current-group identity binding and proof freshness with the product owner before changing approval semantics. Do not weaken the existing backend guard to make a button appear.

## What “delete” currently means

The inspected Member Verification and Database Member UI has no general Delete Member action, and no matching canonical general member-deletion endpoint was found in the scoped source search. An admin can reject or ban using separate status transitions; this is not deletion. `participationStatus="paused"` is documented in the schema as opting out of tournament invitations, so it must not silently be repurposed as a full member deactivation.

The existing `memberDatabase.deleteMemberImport` requires `member_database`, physically deletes all `memberDatabaseRows` belonging to the selected import and the import record, and does not implement a complete member deletion. Existing architecture notes warn that linked claims or storage can remain. It must not be presented as a safe Delete Member button. The audit did not invoke it.

Local deactivation code is a reversible `membershipDeactivatedAt` field, a `member_review` mutation with a required reason and expected-updatedAt check, and an actor/time audit row. It does not change `participationStatus`, delete auth, purge history or enqueue WhatsApp changes. Website eligibility helpers and the authenticated room-registration/notification/outbox paths fail closed for a deactivated profile; existing tournament/registration history is retained.

| Data / external system | Current evidence | Proposed default for member deactivation |
| --- | --- | --- |
| Website profile / canonical eligibility | Status and moderation fields exist; no general deactivation flow found | Add a clearly defined reversible membership state with actor, reason and time; update all active-membership readers deliberately. |
| Imported member row / claims | Separate `memberDatabaseRows`, imports and claims lifecycle | Retain and link historical identity; do not use import deletion as a substitute. |
| Clerk/auth identity | Referenced by profile and notifications; deletion path not audited end-to-end | Preserve authentication; do not delete the auth account as a hidden side effect. |
| Registrations, teams, tournaments, match/history snapshots | Existing application references may rely on identity | Preserve historical integrity and snapshots; assess dependent reads before changing active access. |
| WhatsApp groups | Separate live participation and group-specific permissions | Do not kick automatically. Optionally create a **review-only** reconciliation candidate after product policy is approved. |
| Invitations, Inbox, notifications | Campaigns and notifications have their own owners/ledgers | Prevent new ineligible sends; retain audit/history subject to an approved retention policy. |
| Admin/operational audit | Verification audit and Hermes events exist | Append immutable action evidence with reason and actor; never erase it as a UI side effect. |

The action should require an explicit capability, review of the identity and consequences, a reason, an explicit confirmation, server-side status preconditions, atomic profile/audit changes, duplicate-operation protection, correct realtime feedback and a documented restore path. A new optional field or dedicated status may be needed; a migration is not yet justified until existing readers, privacy requirements and retention periods are enumerated. Permanent erasure requires a separately authorized dependency and retention analysis.

Tests must cover unauthorized/expired roles, stale and duplicate requests, concurrent bot/manual approvals, proof revocation and freshness, status transitions, audit actor/time, realtime UI readback, preserving tournament history, invitations becoming ineligible, and absence of implicit Clerk deletion or WhatsApp kicks.
