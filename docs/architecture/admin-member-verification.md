# Member Verification ownership

## Dependency packet

`/admin/member-verification` → existing route search validation, token/focus boundary,
AdminShell/member_review gate → MemberVerificationAdminSection → row lifecycle and
moderation action hooks → profiles.* → profiles, profileUpdateRequests, signedUsers,
profileVerificationAuditLogs and notifications. Needs Review composes the invitation
workflow; its claims view composes the existing JoinClaimsPanel.

| Owner | Responsibility |
| --- | --- |
| MemberVerificationAdminSection | Existing page DOM, category/search controls, conditional feature composition |
| useMemberVerificationRows | Independent counts/rows, debounce, compatibility responses, continuation/retry and stale result guards |
| useMemberVerificationActions | Existing moderation/update/bulk mutations, shared busy ID, confirmation, session handling and feedback |
| VerificationProfileCards | Server-projected profile/update cards, action availability and private display helpers |
| VerificationQueryStates | Loading/search/count errors and statistics presentation |
| VerificationRolloutPanel | Existing advanced legacy report, diagnostics and explicit bulk action |
| memberVerificationState / memberVerificationTypes | Existing normalization/lifecycle rules and DTOs; original type exports remain compatible |
| CommunityInviteNeedsReviewTools | Persistent selection, filters, subscriptions, campaign/review forms, preview/confirm/send/cancel orchestration |
| CommunityInviteRecipients | Existing selection/filter controls and recipient rows/chips; no new state or subscriptions |
| CommunityInviteComposers | Existing invitation and separate review-notification dialogs; private field presenter |
| CommunityInviteCampaignPanels | Existing campaign list/detail, summaries and cancellation confirmation |
| CommunityInviteTypes | Existing invitation/campaign DTOs |

The verification queries remain counts first, rows second. Needs Review requests
2,000 rows; other categories request 25. Diagnostics omits section and retains the
legacy dashboard response. Counts may update before or after rows. Query key/page
signature guards prevent late retries/pages from replacing a newer category/search.
Keep the 300 ms debounce and existing manual retry/count-retention behavior.

## Invitation and member consumers

Invitation subscriptions remain in the persistent tools owner:
communityInviteCampaigns.getNeedsReviewInviteStatuses, listCampaigns,
getCampaignDetail and previewNeedsReviewSelection;
communityInviteJoinClaims.getNeedsReviewJoinClaimStatuses. Existing commands are
createCampaignDraft → prepareCampaign → queueCampaign/cancelCampaign and separate
previewReviewNotification → sendReviewNotification. Canonical campaign/recipient/
audit/Inbox tables remain backend owned. Scheduled campaign processing stays intact.

JoinClaimsPanel retains list/summary/detail and confirm/reject/approve endpoints in
communityInviteJoinClaims. Member Inbox/community-invite pages keep ownership guards.
Profile/root/home/room/onboarding consume profiles.getMyProfile. Hermes consumes
verification classification/completeness/action helpers and Needs Review/claims data;
frontend extraction does not modify that backend facade or its consumers.
Subsequent backend decomposition retains those API paths and behaviors with focused
plain owners documented in profile-backend.md and community-invitation-backend.md.

## State lifetime compatibility

Hooks stay mounted unconditionally in the same section. Search, category, paging,
count retention and busy ID live until the section unmounts. initialSection/View/
ClaimId seed state only; tab clicks do not synchronize URL search.

Invitation tools mount only under the original renderable Needs Review condition.
Selection, filters, campaign selection, composer forms and subscriptions survive
recipients/campaigns/claims tab switches. JoinClaimsPanel mounts conditionally and
resets its own state on leaving claims. Dialog visibility is conditional, while
form/workflow state remains in tools. Reopening invitation composer intentionally
resets preview/workflow/campaign ID/typed confirmation/idempotency key; edited form
and selected recipients remain. Preserve this distinction.

## Harness and compatibility boundary

Architecture tests bound every owner at 500 lines and prohibit unrelated feature
internals/route imports. The real-tools mounted state test checks selected recipients
and edited composer form survive an internal tab cycle without query commands or
mutations. Existing independent count/row, reactive moderation, search/debounce,
retry/stale-page, normalization and claims tests remain authoritative. Three source
readers follow explicit new owners while retaining their original assertions.

Frontend-only extraction preserves DOM/classes/ARIA/copy, API references, data
sources, query limits, permissions, state transitions and public/member/Hermes
behavior. Existing 2,000-row ceilings and full diagnostics/campaign scans remain
unchanged.

## Capability ownership

Every one of the 27 active frontend API callers enforces member_review at its
registered backend entrypoint: ten profile endpoints, ten campaign endpoints and
seven claim endpoints. The uncalled generic profile status mutation retains its
existing member_review guard. Actor-dependent workflows consume the returned session
to preserve audit labels. Plain shared helpers, member-owned endpoints and internal
cron/batch entrypoints retain their own trust boundaries; sharing tables does not
grant a different admin capability.

Eight uncalled private compatibility APIs retain generic admin access pending proven
ownership: profiles.getExistingUserImpactReport, listMapAggregateExportRows and
listMemberDetailExportRows; communityInviteCampaigns.getCommunityInviteSettings,
setCommunityInviteSettings, updateCampaignDraft, previewCampaign and resumeCampaign.
Do not delete them or invent additional capability grants from table sharing.
Historical caller evidence is recorded in the dated baseline, not as a new policy.

The architecture test checks actual feature API references against navigation and
backend guards. The capability integration catalog exercises all 22 corrected APIs
with a wrong capability, unchanged table/scheduler snapshots, invalid session states
and granted regular-admin/superadmin workflows. Authorized readback covers campaign
preparation/delivery, member-owned invite/claim actions, explicit approval after
Hermes proof, rejection, profile update review, bulk verification and actor labels.

## Approval admission projection

Submission completeness (`approvable`) retains its classification/count meaning.
The Admin cards project `canApprove` from manual admission: complete submitted pending
or needs-review profile, satisfied eligibility attestation, no blocked/security-review
moderation or membership deactivation. Hermes proof is not a manual admission requirement.
The existing Approve control requests a reason and explicit human review confirmation,
then calls `profiles.manualApproveMemberVerificationProfile` with the reviewed updatedAt.
The registered endpoint enforces member_review and derives the actor Admin ID from the
session. The shared action checks the revision and policy again, then uses canonical
profile status, audit and review-notification persistence. It records reason, actor,
timestamp and MANUAL_ADMIN_APPROVAL provenance without writing WhatsApp proof fields.
Repeated submissions cannot create duplicate approval effects; stale revisions reject.
Reactive rows/counts and member access continue to read canonical profiles.

`profiles.approveMemberVerificationProfile`, Hermes and invitation claim approvals keep
their existing automated proof admission. Confirmed claims still require recent canonical
Hermes proof; claim confirmation itself enqueues reconciliation without approval.
Claim rows, details and an open dialog still follow reactive approvalHandoff readback;
absent/revoked proof disables confirmation and the backend remains the final guard.
Missing canApprove still fails closed in frontend normalization.
Hermes absence reconciliation records absence for verified profiles without demoting them;
explicit Admin moderation and deactivation remain available. Manual provenance does not
exempt a profile from those workflows. No schema migration or Hermes configuration change.

The additive manual endpoint and revised canApprove projection must reach the Supabase
plp-runtime before the frontend. Convex is not the production deployment target.

## Query caps and diagnostics — 2026-10-09

Paged review/count queries signal when their 2,000-row ceiling is reached, but the
section currently renders the numeric counts without the `capped`/`authoritative`
flags. Above that ceiling, bucket/search counts may appear complete while omitting
records. The Diagnostics section also calls the compatibility path that collects
profiles, signed users and pending profile updates; its requested `limit: 2_000`
limits the dashboard projection, not those underlying reads. Production cardinality
and impact remain UNKNOWN. Keep those compatibility APIs and add a bounded/paginated
diagnostics contract before changing their query sources.
