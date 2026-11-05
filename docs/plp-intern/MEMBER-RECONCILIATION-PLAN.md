# Member reconciliation plan

## Production execution update — 2026-11-05

This release supersedes the proposal-only removal timing below. A deterministically resolved participant absent from a complete website identity inventory may be removed in the same Hygiene execution after a fresh website and WhatsApp recheck, exact member-group metadata, current bot admin permission, protected-identity checks, write-ahead ledger acknowledgment, successful WhatsApp removal acknowledgment, and a fresh participant snapshot confirming absence. An API failure, incomplete inventory, unresolved LID, duplicate, tag conflict, or unknown removal outcome remains held. Banned, rejected, and profile-action cases retain their established sounding/grace policy where applicable.

The live Ngobrol target is 120363404273588697@g.us and is a community member group. Live metadata identifies 120363406476456502@g.us as the 11-participant community container and 120363409334589269@g.us as its 696-participant announcement group. Neither is a Komun member chat. Komun remains unconfigured because no Komun member group is present in the connected session's participating-group metadata.

Hygiene remains enabled in ENFORCE for 21:20 WIB. Its first post-release execution is pending; the last failed scan predates the deployed contract. No production kick was manually triggered by this release.

## Production execution update — 2026-11-05

This release supersedes the proposal-only removal timing below. A deterministically resolved participant absent from a complete website identity inventory may be removed in the same Hygiene execution after a fresh website and WhatsApp recheck, exact member-group metadata, current bot admin permission, protected-identity checks, write-ahead ledger acknowledgment, successful WhatsApp removal acknowledgment, and a fresh participant snapshot confirming absence. An API failure, incomplete inventory, unresolved LID, duplicate, tag conflict, or unknown removal outcome remains held. Banned, rejected, and profile-action cases retain their established sounding/grace policy where applicable.

The live Ngobrol target is 120363404273588697@g.us and is a community member group. The two other identically named candidates are not Komun member groups: 120363406476456502@g.us is the community container and 120363409334589269@g.us is its announcement group. Komun remains unconfigured because no Komun member chat is present in the connected session's participating-group metadata.

Hygiene remains enabled in ENFORCE for 21:20 WIB. Its first post-release execution is pending; the last failed scan predates the deployed contract. No production kick was manually triggered by this release.

This is a proposal only. The active nightly cleanup must not be treated as safe merely because its most recent run held everyone. At 2026-11-04 21:20 WIB it inspected 537 Ngobrol participants, excluded 11 protected identities, could not load the website inventory, held 526 ordinary participants and removed zero. The separately persisted hygiene state showed 120 held cases; those figures describe different snapshots and must not be added. The bot-admin flag for Ngobrol is a cached health value, not a freshly verified permission. Komun identity, list access and bot permissions remain unverified.

## Recovery alignment — 2026-11-05

The user requires Hermes Hygiene job `976a0270af0d` to remain enabled at 21:20 WIB. Its existing live config (`enabled`, `dry_run:false`, reconciliation writes enabled, exact Ngobrol JID) is the authorization for the existing enforcement policy; the recovery must not introduce a new global pause or additional grace period. The existing confirmed-sounding/24-hour recheck is preserved. Removal for missing website identity requires a complete website index plus an authoritative phone-to-WhatsApp-JID match and no conflicting duplicate/tag identity. A tag mismatch or empty tag by itself is held. Banned/rejected/not-eligible records follow the same warning/grace mechanism; unresolved LIDs and unavailable/incomplete lookups remain held. Parent-community actions remain held until Komun’s own JID and permissions are verified.

Read-only live metadata currently identifies the configured Ngobrol JID as “NGOBROL APA AJA DAH PAK” with 537 participants; bridge health reported the connected bot as an admin. This does not authorize a cross-group action. The code and regression tests are local/integrated; no live reconciliation or kick has been executed.

The local recovery source now defaults to `DRY_RUN`; `REVIEW` can record and notify review cases without removal. `ENFORCE` requires a separate authorization bit and an exact verified JID matching the configured Ngobrol group, and it only admits a unique phone/profile match whose live website status is explicitly `banned` or `rejected`. It still requires a confirmed sounding message ID, 24 actual hours, a fresh complete website inventory and fresh WhatsApp metadata, verified bot presence, an available per-group write-ahead ledger, protected identity checks and the per-run cap. Missing website records, incomplete scans, tag/display-name mismatches and unresolved LIDs stay held. Unknown removal results stay held after one attempt.

Parent-Community removal is hard-held in the local runtime because it can affect linked groups and Komun is unverified. The current nightly job remains configured for live writes in production; these local gates have not been deployed. The separate production containment action is to pause Hermes job `976a0270af0d` (“PLP S4 Membership Hygiene”) before applying any source patch; no job or flag was changed here.

## Canonical evidence

The website/Convex owns identity and eligibility; WhatsApp owns current participation. Verify each configured group JID against its current metadata and an approved target mapping, not its label alone. A parent Community and a normal linked group are distinct resources. Read each group independently through the **existing** connected bridge; do not open another Baileys session. Recheck bot/admin/owner status for each group immediately before any future action.

Normalize Indonesian numbers only after validating that the input consists of a legitimate phone representation and harmless separators. Map `08…`, `+628…`, and `628…` to one E.164-equivalent representation. The existing `normalizePlpPhone` strips all non-digits from arbitrary text, so it needs stricter input validation before it can be relied on for destructive identity decisions. A LID is an opaque WhatsApp identity unless an authoritative, current mapping binds it to a verified phone/JID. Username, display name and member tag are corroborating evidence or review leads, never sole authorization to remove.

| Classification | Required evidence / confidence | Proposed action | Human review |
| --- | --- | --- | --- |
| `MATCHED_VALID` | Unique deterministic website-to-WA binding, current eligible status; high | Keep; record evidence version and group presence. | Only conflicts or stale evidence |
| `MATCHED_BANNED` | Unique binding and current explicit website ban; high | Protect admins/bots first; after approved policy, sounding, grace and fresh independent checks, create bounded removal candidate. | Yes until enforcement policy is explicitly approved |
| `MATCHED_REJECTED` | Unique binding and current explicit rejection; high | Hold for policy review and possible reapplication; a rejection does not automatically define group-removal policy. | Yes |
| `WEB_RECORD_MISSING` | Complete, fresh, authoritative lookup returned no record; medium at best | Hold; invite voluntary verification where appropriate. Missing lookup alone never authorizes a kick. | Yes |
| `PHONE_MISMATCH` | Deterministic binding conflicts with a current phone field; low/medium | Hold and request verification; do not choose a different identity from a name or tag. | Yes |
| `AMBIGUOUS_IDENTITY` | Conflicting or insufficient evidence; low | Hold. | Yes |
| `DUPLICATE_IDENTITY` | More than one plausible canonical profile/JID; low | Hold; resolve duplicate through a separately reviewed process. No automatic data deletion. | Yes |
| `UNRESOLVED_LID` | LID without authoritative phone/JID mapping; low | Hold, never infer a phone from LID digits. | Yes |
| `BOT_OR_ADMIN_EXEMPT` | Current group metadata or approved service identity; high | Keep regardless of other classifications. | Only if role/identity conflicts |
| `PENDING_RECHECK` | Prior warning, incomplete grace, stale data or unavailable source; insufficient | Hold until fresh independent evidence exists. | When still unresolved |

## Proposed transition and safeguards

`OBSERVED → REVIEWED → SOUNDED (confirmed message ID) → GRACE (at least 24 actual hours) → FRESH_RECHECK → APPROVED_CANDIDATE → ACTION_REQUESTED → CONFIRMED/HELD/FAILED`. A change to identity, status, group membership, role, consent/policy, or an unavailable source returns the case to `HELD` or `REVIEWED`; an unknown send acknowledgment never starts a countdown. Validate the current group participant and website record immediately before any future kick. An unsuccessful lookup, an empty tag, a display-name mismatch or an incomplete profile is not sufficient.

Use dry-run by default; a kill switch; per-group action and scan ledgers; reason/evidence codes; actor and timestamps; unique action keys; bounded batch and rate limits; explicit cancellation; no cross-group cascade for ambiguous identity; and independent retries for partial failure. Do not reuse the current parent-community removal as proof of a Komun group-only action: its linked-group semantics and authorization remain unproven. A removal must require the intended group and fresh confirmation for that group, even if another group was handled earlier.

## Existing code and required work

Reuse the existing bridge, candidate/ledger states, grace timer, participant metadata, LID mapping infrastructure and `syncJoined` proof path only after validating their contracts. Tighten `~/.hermes/hermes-agent/scripts/whatsapp-bridge/plp_onboarding.js` `isFreshInvalid` and its call sites, especially the `member_action_required`, `empty_member_tag` and `true_no_web_identity` paths. Compare and reconcile its missing `inspectWhatsAppData`, `syncMembershipHygieneCases`, and `consolidateDeterministicDuplicates` API expectations with `convex/hermesOnboarding.ts`; do not restore destructive consolidation as a side effect of identity reads. The existing lookup scans at most 5,000 profiles, so a bounded result must explicitly signal incompleteness rather than imply absence.

Add tests for normalization, LID non-inference, duplicates, protected identities, stale snapshots, both group JIDs, grace timing, role changes, independent rechecks, kill switch, caps, partial group failure, duplicate suppression and unknown acknowledgments. First demonstrate the complete result with anonymized dry-run output. No action preview beyond the aggregate holds above can be trusted until the website inventory and Komun access are independently verified.
