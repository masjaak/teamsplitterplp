# Profile backend contracts

`profiles.ts` owns the registered `api.profiles.*` entrypoints. Registrations,
validators, server-derived Clerk ownership and existing admin guards remain at that
boundary. Plain internal modules contain no query/mutation/action registration and
must never import the facade. Existing helper/DTO/enum exports remain compatible.

## Shared foundation

| Owner | Responsibility | Consumers |
| --- | --- | --- |
| lib/profileModel | Existing profile, signed-user and update-request shapes | Profile domain internals |
| lib/profileMembershipPolicy | Status normalization, submission completeness, classification, legacy trust/impact and WhatsApp proof predicates | Profile projections/actions; Hermes and claims |
| lib/profileVerificationSearch | Existing normalization, match ranking and search predicates | Verification projections/queries; campaign selection |
| lib/profileMemberWorkflow | Pending-review notifications, reconciliation patch/enqueue and privileged account exclusion | Profile registration/updates/actions; Hermes, campaigns and claims |
| lib/profileVerificationActions | Existing status patch and guarded transition/audit/notification orchestration | Profile endpoint delegates; Hermes and explicit claim approval |
| lib/profileVerificationProjection | Verification DTOs, row projections, legacy dashboard and diagnostics | Verification queries and compatibility helper exports |
| lib/profileVerificationQueries | Section pagination, canonical counts, search ranking and impact report | Original admin query registrations |
| lib/profileUpdateReview | Existing review whitelist, request snapshot/replacement, approval and rejection | Member editing/onboarding and original review registrations |
| lib/profileOnboarding | Profile creation and canonical onboarding upsert | Original authenticated member registrations |
| lib/profileMemberEditing | Own profile/pending-request reads, nickname availability and partial edits | Original member/public registrations |
| lib/profileMapExports | Public map and existing admin aggregate/detail exports | Original public/admin registrations |

Hermes Onboarding, invitation campaigns and join claims import these plain helpers
directly. Member frontend API calls continue to use the registered profiles facade.
Pure compatibility tests can keep their original helper imports from profiles.

## Policy compatibility

Classification priority remains blocked/banned → rejected → verified → needs review
→ complete, submitted pending → needs update. Current stored status and UI bucket
are distinct. Privileged active admin accounts remain outside member automation.
WhatsApp verification requires existing Hermes group-presence proof.
Verification projections preserve approvable as completeness and derive canApprove
from manual Admin admission (see admin-member-verification.md). The recovered manual
endpoint requires reason, confirmation, reviewed revision and server-derived Admin actor;
it records MANUAL_ADMIN_APPROVAL without fabricating proof. Automated callers retain
the canonical WhatsApp proof predicate.
Confirmed claim projections apply the same proof blocker. This response addition
has no profile schema/synchronization field; backend precedes frontend at release.

Generic updateMemberVerificationStatus, applyMemberVerificationAction and advanced
legacy bulk verification have different admission/restore/moderation/reason rules.
Keep their separate workflows until an explicit, tested product change establishes
a common contract. Do not consolidate them during extraction.
Legacy bulk verification writes only when dryRun is explicitly false. Omitted or
true dryRun values project eligibility without profile/audit writes, matching the
returned dry-run label. The existing admin confirmation sends explicit false.

Notification/audit ordering, dedupe keys, profile snapshots/patch versus replace,
legacy read compatibility, undefined fields, 2,000-row scan ceiling, search ranking
and cursor format must survive decomposition. No new profile synchronization table
or speculative index/migration belongs in this refactor.

## Executable boundaries

Architecture tests bound internal owners, prohibit registrations/facade imports and
preserve ConvexError for errors from backend helpers. Endpoint auth scans remain on
actual registrations. Existing member verification, migration, member identity,
onboarding, admin/public synchronization, query optimization, Hermes, invitation and
claim integration suites remain authoritative.
`apiFacade.contract.test.ts` compares the facade with the captured pre-extraction
contract: all registration names/kinds/argument validators and existing exports.
Update that fixture only for a separately reviewed API change, never to accommodate
an accidental extraction regression.

The facade retains all original registrations, literal argument validators and
auth calls. It passes server-derived Clerk identity and the existing admin actor
to internal delegates. No internal owner derives its types from the registered API;
onboarding/editing reuse existing profileValidation input types. Return types remain
inferred, preserving generated frontend contracts.

## Read compatibility and access paths

Section rows and counts use profiles.by_updatedAt with the existing 2,000-row cap.
Pending updates use profileUpdateRequests.by_status plus referenced profile reads.
Search adds the existing bounded signedUsers scan. Cursors retain the mv1 format,
section/search validation and stable match-score/update-time/ID ordering. Legacy
dashboard, impact and admin export paths retain their existing collect behavior;
no speculative index or removal of an unknown external caller accompanies movement.
Public map uses profiles.by_memberStatus; member reads/writes use
profiles.by_clerkUserId, nickname checks use profiles.by_ingameNickname, and own
pending requests use profileUpdateRequests.by_profileId_status.

Verified member edits remain proposed snapshots until admin approval. Replacing an
existing pending request preserves its identity and does not send a second new-request
notification. A no-change request returns without writing. Approval and rejection
retain their separate profile patch/audit/notification ordering. No business policy or
permission change accompanies this decomposition. Invitation/claim backend owners
are documented in community-invitation-backend.md; their capability audit remains
separate unfinished work.
