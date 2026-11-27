# Migration closure — Convex → Supabase + Cloudflare R2

Operational status: **CLOSED BY OWNER ACCEPTANCE** (2026-11-27) — owner checked the app manually, no functional issues.
Formal status: **PARTIAL — 9/11 gates.** `clerk_auth_rls_verified` and `full_e2e_regression_verified` remain `blocked` (deferred, not verified) → MEMBER-SEC-001/002, MEMBER-QA-001.

## Final architecture
- Frontend: TanStack Start / React / Vite on Vercel (`VITE_PLP_CONVEX_RUNTIME=enabled`).
- Backend: Supabase `plp-runtime` Edge Function runs the original `convex/*.ts` handlers on Postgres (`plp_runtime.documents`; immutable snapshot `plp_runtime.compat_documents`; settings/admin auth in `plp_app`).
- Storage: Cloudflare R2 via `plp-media-prod` Worker (HMAC-signed reads, expiring signed uploads).
- Auth: Clerk (members, JWT template `convex`); custom admin username/password sessions + RBAC (`plp_app.admin_access`).
- Jobs: pg_cron → `plp_runtime.scheduler_tick_v1` every minute. Hermes (owner Mac) → plp-runtime HTTP API.
- Convex: no runtime requests observed (admin crawl 26/26 routes: 0 Convex requests).

## Production
- Deployment `dpl_APXNukLmYaUhFf3quS3Hxq3J4wHd`, commit `dcdf26b` (branch `migration/hermes-supabase-20261127`). Rollback `dpl_5xddnxCgADXRk9pwQWoXv33caRfo`; procedure in docs/RELEASE-ROLLBACK.md.
- Canonical: the visual workstream's local `production/plp-canonical` (`96be682`) contains 85620dc, 3ab8435, ba11420, dcdf26b; **origin canonical does not yet** — their next push/release must carry it.

## Verified evidence
| Area | Result |
|---|---|
| Data snapshot, deltas, 71 collections, R2 bytes, rollback | passed gates (see runtime-cutover-evidence-2026-11-26.md) |
| Admin app | owner account: login, session restore, 26/26 routes, 0 errors |
| R2 | upload → save → refresh → signed readback → restore; tampered token 403 |
| Member registration | owner test member `hihu` (clerk user_3ISg0…): 1 profile, audit `member_status_changed` (Member), admin queue entry; owner then rejected it (audit by Reza Pahlevi) |
| Hermes | fresh event → pickup → WhatsApp admin group delivered + `deliveredAt` persisted; dedupe key per profile; 1 delivery since cutover, no replay |
| Scheduler | pg_cron tick every minute; reconciliation scan ~15 min |
| Unauthenticated member reads | `profiles:getMyProfile` without token → Unauthorized |

## Remaining (blocked gates)
- `clerk_auth_rls_verified`: cross-member read/write denial needs two real member sessions (Clerk bot protection blocks automated sign-up).
- `full_e2e_regression_verified`: restricted-admin RBAC needs an owner-created Analytics-only admin; member journeys (tournament/merch/notifications) beyond registration not yet run by a member session.

## Operational limitations
- Member/bulk/noon-invite/match-reminder/push delivery intentionally OFF until owner activation.
- Login / Google OAuth feels slow after logout → MEMBER-PERF-001 (docs/BASELINE-member-redesign.md), deferred.

## Deferred verification (required before the next production release)
| ID | Work | Gate |
|---|---|---|
| MEMBER-SEC-001 | Two real member sessions: A↔B read/write denial, forged clerkUserId args, unauthenticated, PostgREST on plp_runtime. Harness: scripts/runtime-member-e2e.mjs (DEV; adapt tokens for prod). | clerk_auth_rls_verified |
| MEMBER-SEC-002 | Analytics-only admin: analytics allowed; community/media/admin-management mutations rejected server-side. Harness: scripts/e2e/prod-admin-e2e.mjs with PLP_LIMITED_USERNAME/PASSWORD. | full_e2e_regression_verified |
| MEMBER-QA-001 | Approved member → Home/Profile, refresh, re-login; installed PWA update from an older release. | full_e2e_regression_verified |
| MEMBER-PERF-001 | Login/logout/Google OAuth latency (see BASELINE-member-redesign.md). | — |

## Release coordination
**Update 2026-11-27 (member redesign):** recovered from `14ac997` (branch `release/plp-v02-production-candidate-20261123`).
`origin/production/plp-canonical` is now `c119130` and contains 85620dc, 3ab8435, ba11420 and dcdf26b, so the warning
below is resolved. Gate status unchanged: 9/11, `clerk_auth_rls_verified` and `full_e2e_regression_verified` still blocked.
MEMBER-PERF-001 has app-side fixes on `redesign/member-app-v01` (see docs/MEMBER-PERFORMANCE-REPORT.md); real-session timing still unmeasured.

Original note (historical):
origin/production/plp-canonical (`4f2d1d3`) lacks 85620dc, 3ab8435, ba11420, dcdf26b. The visual workstream's local canonical (`96be682`) has them. **Never release from origin canonical until it contains `dcdf26b`** — that would revert the member fixes. The visual workstream pushes 96be682 (their unreleased landing work) as part of their release.
