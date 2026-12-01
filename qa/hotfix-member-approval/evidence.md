# Issue #29 manual approval hotfix — 2026-12-01

Recovered contract: historical commit f3ccf8e introduced manualApproveMemberVerificationProfile
with reason, confirmation and reviewed revision. Schema still retains profile/audit provenance.
Current 77a035e omitted that path. Shared automation must remain proof gated.

RED: new manual admission integration suite failed 16/16 before implementation.
GREEN: manual suite 30/30; focused approval/automation/capability 99/99;
consumer/access/notifications/facade/architecture selection 180/180.
Typecheck and frontend/backend reference contracts PASS. Manual notification lifecycle PASS 9/9;
explicit expired-proof matrix PASS 46/46 (manual allowed, automated rejected).
The initial sandboxed gate hit network-harness permission failures; the same isolation tests
PASS 15/15 with required permissions. The authorized full suite PASS: 528 files / 5,190 tests. Its first build stopped on missing
local production bindings; canonical public build bindings were validated against the live
runtime and the subsequent production build PASS. Final clean release gate pending.

Authenticated DEV acceptance on plp-runtime v47 PASS: newly created isolated Clerk test
identity and member_review Admin, no fabricated WhatsApp evidence; automated approval rejected
without proof; missing reason/invalid Admin rejected; manual approval persisted through a fresh
member query, Verified list and audit reason/actor/provenance; repeated submission rejected.
Cleanup PASS. CLI 2.81.3 could not run the existing --remote fixture contract; switched to
already-installed 3.4.0. The interrupted first test identity was explicitly deleted.
DEV v46 rollback preserved locally at /private/tmp/plp-manual-dev-v46.ts.

Production baseline: plp-runtime v31. Authenticated Superadmin UI readback before deployment:
207 Needs Review, 644 Verified; all 207 rendered Approve controls disabled. No production member status writes performed.
Production release and post-deployment verification pending; do not treat DEV acceptance as
production completion. No Hermes configuration, schedule, prompt, API, bot or group changes.

Final canonical bundle acceptance repeated on DEV plp-runtime v48: PASS, including cleanup.
Bundle SHA-256: 9dbf74a9619eeb1e8860d7a7fcd29185280c764ea45e2ddc26c06f98d625c109.

Pre-commit isolated route smoke PASS 52/52, hydration 52/52, runtime errors 0.
Initial smoke latched an early missing fixture marker on landing-assets despite correct final
mode/hydration; unchanged retry PASS. No harness assertions or unrelated page code changed.
