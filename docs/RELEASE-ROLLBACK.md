# PLP release and rollback checklist (Supabase runtime)

Applies to every production release from `production/plp-canonical`
(`/Users/masjak/Developer/teamsplitterplp-hermes-release`).

## Release (in order)

1. `git fetch origin`; the canonical worktree must be clean and `origin/production/plp-canonical`
   must be an ancestor of the release commit (another workstream also releases landing work).
   Merge it first, never force-push.
2. `npm test`, `npm run typecheck`, `RELEASE_BASE_SHA=<live sha> RELEASE_SCOPE=<scope> node scripts/release-guard.mjs`.
3. Database: apply only reviewed migrations, in order, with `scripts`-style apply + record
   (`supabase_migrations.schema_migrations`). Migrations must be additive (new functions/tables/
   columns, `coalesce` backfills) so the previous frontend keeps working.
4. Edge: deploy `plp-admin` to DEV, run `scripts/admin-edge-integration.mjs`, deploy to PROD,
   run it with `PLP_TARGET=prod` (no-change mode). The PROD allowlist only grows.
5. Frontend: `vercel deploy --prod --skip-domain` (hosted build with production env, no domain).
6. Verify the staged URL: landing pixel diff vs live at equal Hall scene state, `/admin` canonical
   login, public/member routes, zero `convex.cloud` requests.
7. Record the live deployment id as the rollback target, re-check the alias has not moved, then
   `vercel promote <staged>`. Verify `pakloginpak.web.id` and `www`.

## Failback

| Layer | Action | Time | Verified |
| --- | --- | --- | --- |
| Frontend | `vercel promote <previous dpl id>` (alias swap; DNS untouched) | ~20 s | 2026-11-26 10:36:32Z → dpl_83TZ… served old `/turnamen`; 10:36:52Z restored dpl_DFhx… |
| Edge | redeploy previous `plp-admin` from its commit (`supabase functions deploy plp-admin --remote=<ref>`) | ~30 s | previous frontend ran against the new Edge during the drill |
| Database | not needed for frontend failback: migrations are additive and the previous frontend ran against the new schema during the drill. Destructive down-steps below only if an object itself is faulty. | — | — |
| Admin modules | remove a path from `SUPABASE_READY_ADMIN_PATHS` (feature flag) → module shows the migration notice | release | crawl |
| PROD operations | remove an operation from `productionEnabledOperations` → 503 before any RPC | Edge deploy | contract tests |

DNS: `pakloginpak.web.id` and `www` are Vercel aliases on project `prj_q1DQnttZX1oNNRWi8UQlmuhRAZjZ`;
rollback never changes DNS. Convex is retired (write cutoff) and is not a failback target.

## Down-steps for 2026-11-26 migrations (only if the object is faulty)

- `20261126120000`: `DROP FUNCTION public.plp_public_tournament_list_v1();`
- `20261126091000`: keep columns (data only added); revert by `UPDATE` to NULL is unnecessary.
- `20261126090000`: `DROP TRIGGER plp_app_mabar_settings_public_status_v1 ON plp_app.mabar_settings; DROP FUNCTION plp_runtime.sync_public_portal_status_stream_v1(), public.plp_public_portal_status_v1(); DROP TABLE public.plp_public_portal_status_stream_v1;`
- `20261126050857`: settings rows came from source documents; restore a row with
  `UPDATE plp_app.<table> t SET payload = d.payload FROM plp_runtime.compat_documents d WHERE d.convex_id = t.id;`
- `20261126050743`, `20261126005835`: `DROP FUNCTION public.plp_admin_settings_v1(text, text, jsonb);` / `DROP FUNCTION public.plp_admin_dashboard_summary_v1(text);`
- `20261126005822`: settings tables hold owner edits after release; back up with
  `CREATE TABLE plp_app.<t>_backup AS TABLE plp_app.<t>` before any drop.

Each down-step must be recorded by deleting the matching `supabase_migrations.schema_migrations` row.
