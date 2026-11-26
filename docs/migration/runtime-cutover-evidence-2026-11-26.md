# Runtime cutover evidence — 2026-11-26

## all_collections_modeled
- 71 registered source collections (61 populated, 10 empty). Every one is served by its original
  Convex functions through `plp-runtime` (203 modules, `supabase/runtime/modules.ts`).
- 53 populated collections live in `plp_runtime.documents` with original `_id`s; PROD document counts
  equal the verified snapshot for all 53; payloads equal the snapshot except 1 `publicReviews`
  document approved by an admin through the runtime on 2026-11-26 14:10Z (legitimate write).
- 8 collections are owned by `plp_app` (plp-admin): 5 settings collections (1 row each, imported by
  `20261126050857`, newer runtime fields kept); `admins` 8/8 identities with source credentials and
  `adminAccess` 5/5 (`20261126150000`, asserted credential equality); `adminSessions` are not carried
  over by design (all 238 historical sessions are expired opaque tokens; logins issue new ones).
- `_storage`: 137/137 records match source sha256 and size (`20261126131000`).
- Access: `plp_runtime.documents` and `compat_documents` have RLS on and no anon/authenticated
  grants; only the runtime (service connection) reads them. Authorization is the original Convex
  code (requireAdmin*, Clerk identity) — verified by RBAC/invalid-session negatives in
  `scripts/runtime-integration.mjs` and `scripts/admin-edge-integration.mjs`.

## app_backend_replaced
- Frontend: `getConvexClient()` returns `PlpRuntimeClient`; production crawls (public, member entry,
  admin) show 0 requests to `*.convex.cloud`; the root no longer preconnects to Convex.
- Server: the Vercel middleware room-metadata lookup moved to the runtime (`f38dcdc`; live
  `x-plp-og: room`, previously `convex-error`).
- Storage: R2 via `plp-media` Workers. Scheduler/crons: pg_cron → runtime (`20261126140000`).
- Hermes bridge Convex polling disabled (owner machine config, 0 Convex calls observed after).
- Remaining Convex strings in the bundle are the dormant `VITE_CONVEX_URL` fallback in
  `src/lib/convex.ts` (never reached when Supabase bindings exist) and error-message text.
- Concurrency: 12 concurrent read-modify-write mutations, 3 runs, 0 failures, 0 lost updates
  (`scripts/runtime-concurrency.mjs`); two simultaneous scheduler ticks over 5 jobs → each job
  `success` with `attempts=1`.
