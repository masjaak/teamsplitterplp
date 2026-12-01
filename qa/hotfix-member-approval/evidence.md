# Issue #29 manual approval hotfix — production verified, 2026-12-01

Code: bea8b683bec0ca7cd8f43190928b1e5951d2f2a1, canonical production/plp-canonical.
Recovered the historical explicit manual endpoint/contract from f3ccf8e without blindly
reverting its unrelated changes. Manual review and automated proof admission remain distinct.

Manual Admin approval requires member_review, reason, explicit confirmation, reviewed
updatedAt, complete eligible profile, valid status and no blocked/security-review moderation
or deactivation. Canonical profile, audit, notification and reactive readback owners remain.
Actor ID/label and timestamp are server-derived; MANUAL_ADMIN_APPROVAL is persisted without
writing WhatsApp proof. Automated/Hermes/invitation admission and configuration are unchanged.

TDD RED: initial new manual suite failed 16/16 before implementation.
GREEN: manual suite 30/30, proof matrix 46/46, focused approval/automation/capability 99/99,
consumer/access/notification/facade/architecture selection 180/180, notification lifecycle 9/9.
Final clean ADMIN_FEATURE_FIX release:check PASS all 10 gates: 528 files / 5,190 tests,
typecheck/API contracts, production build, public artifact 215 files, desktop/mobile visual
diff 0.000%, Hermes isolation, stable routes, isolated browser smoke 52/52 and clean guard.

DEV plp-runtime v48 accepted the exact final production bundle through authenticated real
Clerk test identity/Admin workflows: automatic proof guard, auth/reason guards, manual
approval, fresh member readback, Verified list and reason/actor/provenance audit. Cleanup PASS.
Initial acceptance also passed v47. DEV v46 rollback: /private/tmp/plp-manual-dev-v46.ts.

PROD plp-runtime v32 ACTIVE. Non-mutating invalid-session probe proved the recovered endpoint
is registered and authorization enforced before frontend rollout. Vercel deploy:prod guard
passed; dpl_59HhABR7cn7N94nm2GRajYupShr9 READY on pakloginpak.web.id in the canonical project.
Runtime v31 rollback bundle: /private/tmp/plp-manual-prod-v31-rollback/.

Authenticated production Admin UI acceptance used one marked synthetic QA profile only.
Scoped SQL seeded/cleaned that test fixture; approval itself used the actual UI and canonical
mutation. No real pending member was approved or changed. Without WhatsApp proof, Approve
was enabled for the eligible fixture. Cancelling confirmation left needs_review and no audit.
Required reason plus explicit confirmation then succeeded; reactive row left Needs Review.
After a full reload the fixture appeared under Verified Members, Approve was absent, and
counts changed from 208 Needs Review / 644 Verified to 207 / 645. Canonical database readback
proved verified_member, MANUAL_ADMIN_APPROVAL, exactly one audit, authenticated Admin ID,
matching actor label, exact reason and matching server timestamp. WhatsApp proof stayed absent.
Fixture/test audit cleanup PASS remaining 0; reactive UI returned to 207 / 644.
Structured sanitized evidence: production-acceptance.json.

Harness observations retained rather than hidden: sandbox network-isolation tests failed
without local binding permissions, then passed 15/15 with required permissions. A local
production build initially lacked bindings; existing canonical public bindings were validated
against the live runtime and used for the successful build/gate. One smoke latched an early
missing fixture marker despite correct final mode/hydration; unchanged retry passed. One
full run stalled in unchanged Community Settings tests; isolated recheck passed 2/2 and the
unchanged complete clean gate subsequently passed all 5,190 tests. No assertions, thresholds,
harness source or unrelated page code were changed to obtain a green gate.
