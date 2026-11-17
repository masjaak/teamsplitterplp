# PLP Supabase + R2: cutover / rollback controls

## Source and scope

Canonical live source: production/plp-canonical; framework TanStack Start +
Clerk + Convex, NOT Next.js. The source has approximately 68 application route
files, 208 backend Convex TS modules, and 140 backend Convex test files.
The existing Convex production build script names mellow-ermine-742.
Do not confuse GitHub main (different schema) with the production branch.

The PLP source snapshot of Nov 17 has 71 application collections, 63,571
documents, and 137 storage objects. Raw data is in Supabase DEV, and 9 initial
typed domain tables have 4,303 records with exact per-table count checks.
The original ZIP is private and must never be committed or shared.

## Architecture to implement before live cutover

- Keep Clerk as the sole login/identity provider. Configure Clerk's current
  **third-party authentication** integration in Supabase; use verified tokens,
  never untrusted client-supplied Clerk user IDs as authority.
- Build server-side domain adapters matching existing Convex queries, mutations
  and realtime subscriptions. Frontend feature flags must default to Convex
  until coverage is proven per workflow. Do not assume replacing useQuery
  with fetch preserves realtime semantics.
- Access control: owner-only profile mutations, read-safe public projections
  for member reviews, rooms and schedules; admin capabilities must be checked
  server-side for every mutation. Explicit row-level policies and permission
  tests required before granting public/third-party roles any schema usage.
- Migrate all 71 source collections and all persisted field variants, including
  Hermes, notifications, guest/admin sessions, tournament snapshots, revisions,
  receipts and merchandising. JSONB staging may support legacy reads but is
  NOT a permanent substitute for a reviewed domain schema and query indexes.
- R2: upload, full SHA-256 readback, keep storageId → bucket/key map. Never
  expose private objects by enabling a bucket-wide public URL. Use authorized
  signed GET / upload URLs where needed and establish media retention rules.
- Scheduled jobs: current Convex includes match reminders, inbox purging, room
  auto-close (1 minute) and invitation campaign at 12:00 WIB, plus Hermes
  outbound queues. Move job ownership exactly once; do not run two dispatchers.
- Audit cron ownership, dedupe keys, feature controls and existing worker
  secrets. Preserve delivery idempotency and a reversible OFF switch.

## Hard release gates

The private Supabase DEV table plp_migration.cutover_gates records status and
evidence. All must have passed with demonstrated QA before production changes.

- Source deployment identity and data inventory.
- R2 object bytes verified.
- All collection mappings + contract parity.
- Clerk Supabase TPA configured + RLS/authz tests passed.
- TanStack Start endpoints and subscriptions migrated.
- Hermes/Guardian jobs migrated with exactly-once and fail-closed semantics.
- Final post-snapshot delta sync under a defined write freeze.
- Browser E2E + production-like load check of public routes, admin functions,
  signup/approval, tournament flows, notifications, merch and media.
- Verified rollback including dual-system drift procedure.

## Cutover sequence (NOT yet authorized to execute)

1. Complete the above on an isolated staging deployment that does not send
   messages to real members; ensure real-world outbound effects are suppressed.
2. Prepare Supabase PROD with approved migrations, credentials and RLS.
3. Schedule an explicit maintenance window, pause Convex writes and outward
   Hermes/Guardian delivery, drain in-flight jobs, retain audit evidence.
4. Export final production snapshot or apply a verified incremental delta, and
   reconcile both record counts and content checksums (not just totals).
5. Transfer and verify final R2 files, generate protected serving paths.
6. Run release:check, npm test, npm run build and end-to-end smoke on the
   exact commit; ensure only one job scheduler is enabled.
7. Deploy behind a reversible feature flag/alias, validate health + security.
8. Turn on Supabase writes and new scheduler only after cutover acceptance,
   then monitor and reconcile. Keep Convex readable for rollback.
9. Failback only with a documented reconciliation of post-cutover new writes;
   never simply switch URLs back and silently lose new member data.

## Immediate status

As of the first DEV projection: raw snapshot import, initial 9-table projection
and operator-attested source identity are passed or documented. R2 bytes,
full app, auth/roles, migration of jobs, final delta and E2E are NOT done.

**No release merge, no Vercel production deploy, and no Convex deletion**
should be performed at this stage.
