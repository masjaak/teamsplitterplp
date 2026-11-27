# Migration closure — Convex → Supabase + Cloudflare R2

Status: **PARTIAL — 9/11 gates** (2026-11-27). Two gates wait on owner-provided test identities only.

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
