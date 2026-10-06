# Community invitation backend ownership

The registered communityInviteCampaigns and communityInviteJoinClaims modules own
their existing API paths, validators and member/admin/internal boundaries. Internal
owners are plain functions and never import either facade. Permission changes are
separate from architectural movement.

| Internal owner | Responsibility |
| --- | --- |
| communityInviteCampaignCore | Existing domain types/limits, text/key/draft validation, settings, audit primitive and campaign projection |
| communityInviteSelection | Current invite/claim status, canonical eligibility/ownership, server selection, roster snapshot and preview |
| communityInviteCampaignAdmin | Existing settings, draft/prepare workflows and list/detail delivery summaries |
| communityInviteCampaignDelivery | Shared queue core, noon automation, batch processing, resume/cancel/expire |
| communityInviteReviewNotifications | Separate review-message preview/delivery and operation-scoped dedupe |
| communityInviteJoinClaimReview | Existing claim ownership cross-checks, decision eligibility/note validation, member decision notification and approval audit lookup |

Campaign registration/auth plus the existing member invite context remain in the
308-line facade. The 654-line claims module remains bounded orchestration for nine
registrations, member retry/cooldown lifecycle, admin projections and explicit claim
approval. Its review helpers have a separate 90-line owner. No additional abstraction
is needed for these existing workflows.

## Runtime compatibility

Schedulers retain internal.communityInviteCampaigns.processCampaignBatch and
expireCampaign. The noon cron retains runNoonInvitationJob. Admin guards stay at
public registrations; internal cron/batch processing and member ownership do not
inherit a section-token requirement. Shared queue logic is used by both admin and
noon automation.

Preserve settings defaults/safety gates, 500-recipient and batch limits, noon date
and operation keys, recipient snapshots, canonical identity validation, first-write
timestamps, stale batch tokens, counters, partial-failure handling and audit order.
Inbox creation precedes push processing. Separate review messages retain their own
operation-scoped dedupe and eligibility checks. Invitation delivery does not directly
enqueue Hermes operational events; claim attempts retain their existing admin/Hermes
notifications and explicit approval/reconciliation handoff.

Claim confirmation and member approval remain separate events. Member ownership,
controlled gates, terminal/retry states, cooldown, notes, attempt-scoped notifications,
approval proof and idempotent audit/notification ordering remain unchanged.

## Access paths and harness

Selection retains profiles.by_memberStatus and conditional signedUsers collection.
Latest invitation/claim state uses by_profile_createdAt/by_profile_updatedAt;
candidate identity and subscription lookups retain their existing bounds. Campaign
lists use by_createdAt; drafts/noon idempotency use by_idempotencyKey; recipients use
by_campaign/by_campaign_processing/by_notificationId. Claims retain their existing
status/campaign pagination indexes, summary/status caps and referenced document reads.
No speculative index, synchronization table or migration accompanies decomposition.

memberVerificationApi.contract.test.ts checks the original facade export names,
registration kinds/validators and shared literal validators for all three connected
modules. Existing profile fixture contents remain unchanged. Architecture checks
bound owners, prohibit facade/registration imports and protect scheduler/cron paths.
Campaign, review-notification, claim, approval, Inbox/Hermes and real frontend state
tests remain authoritative. Active Member Verification callers now enforce
member_review at their facade registrations. Uncalled campaign compatibility APIs
retain generic admin access pending proven ownership; the focused verification
document lists that boundary. Member/internal paths and plain shared logic retain
their original policy.
