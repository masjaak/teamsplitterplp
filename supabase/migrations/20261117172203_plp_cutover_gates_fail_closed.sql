
create table if not exists plp_migration.cutover_gates (
 gate_key text primary key,
 status text not null default 'blocked' check (status in ('blocked','passed')),
 notes text,
 evidence_ref text,
 verified_at timestamptz,
 constraint gate_verified_consistency check (
  (status='passed' and verified_at is not null and evidence_ref is not null)
  or (status='blocked' and verified_at is null)
 )
);
insert into plp_migration.cutover_gates (gate_key,status,notes,evidence_ref,verified_at)
values
 ('raw_snapshot_import','passed','63,571 source records, 71 source collections reconciled; imported only into isolated DEV','Supabase DEV plp_migration.import_runs 9285d269-f05e-41c3-92d7-353559a62d1f',now()),
 ('core_domain_projection','passed','Nine initial typed tables, 4,303 records, counts match source; other collections unimplemented','scripts/migrations/project_core9_dev.sql',now()),
 ('source_identity_verified','blocked','Need independent verification that current live PLP production is the intended deployment',null,null),
 ('source_deltas_synced','blocked','Snapshot is dated; subsequent production writes need replay or maintenance-window resnapshot',null,null),
 ('r2_file_bytes_verified','blocked','137 file metadata records still pending actual SHA-256 checked R2 copy',null,null),
 ('all_collections_modeled','blocked','Current domain schema only covers 9 of the 71 snapshot collections',null,null),
 ('clerk_auth_rls_verified','blocked','Clerk third-party auth and authorization for all supported workflows incomplete',null,null),
 ('app_backend_replaced','blocked','TanStack Start frontend still uses Convex reactive hooks and mutations',null,null),
 ('hermes_guardian_jobs_verified','blocked','Move and prove exactly-once operational jobs, feature flags and external worker access',null,null),
 ('full_e2e_regression_verified','blocked','Need auth, admin, tournament, notifications, merch, storage and background job E2E pass',null,null),
 ('rollback_plan_verified','blocked','Need explicit reversible release checklist, failback and DNS/feature flag strategy',null,null)
on conflict (gate_key) do nothing;
alter table plp_migration.cutover_gates enable row level security;
revoke all on plp_migration.cutover_gates from public,anon,authenticated;

