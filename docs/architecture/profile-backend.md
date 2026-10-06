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

Hermes Onboarding, invitation campaigns and join claims import these plain helpers
directly. Member frontend API calls continue to use the registered profiles facade.
Pure compatibility tests can keep their original helper imports from profiles.

## Policy compatibility

Classification priority remains blocked/banned → rejected → verified → needs review
→ complete, submitted pending → needs update. Current stored status and UI bucket
are distinct. Privileged active admin accounts remain outside member automation.
WhatsApp verification requires existing Hermes group-presence proof.

Generic updateMemberVerificationStatus, applyMemberVerificationAction and advanced
legacy bulk verification have different admission/restore/moderation/reason rules.
Keep their separate workflows until an explicit, tested product change establishes
a common contract. Do not consolidate them during extraction.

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
`profilesApi.contract.test.ts` compares the facade with the captured pre-extraction
contract: all registration names/kinds/argument validators and existing exports.
Update that fixture only for a separately reviewed API change, never to accommodate
an accidental extraction regression.

Further projection/query/member-editing/onboarding/export/update-review extraction
is needed to finish making the facade thin; the shared foundation alone is not the
completed backend architecture.
