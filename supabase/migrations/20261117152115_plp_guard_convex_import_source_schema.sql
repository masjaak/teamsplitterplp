
create or replace function plp_migration.validate_document_source()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  run_schema_sha text;
  run_status text;
begin
  select i.source_git_blob_sha, i.status
    into run_schema_sha, run_status
    from plp_migration.import_runs as i
   where i.run_id = new.run_id;

  if run_schema_sha is null then
    raise exception 'Import run is missing a registered source schema version';
  end if;

  if run_status not in ('prepared', 'importing') then
    raise exception 'Import run is not accepting documents';
  end if;

  if not exists (
    select 1
    from plp_migration.source_schema_collections as sc
    where sc.git_blob_sha = run_schema_sha
      and sc.collection_name = new.collection_name
  ) then
    raise exception 'Source collection is absent from the import run schema version: %',
      new.collection_name;
  end if;

  return new;
end;
$$;

revoke all on function plp_migration.validate_document_source()
  from public, anon, authenticated;

drop trigger if exists trg_validate_convex_document_source
  on plp_migration.documents;

create trigger trg_validate_convex_document_source
before insert or update of run_id, collection_name
on plp_migration.documents
for each row
execute function plp_migration.validate_document_source();

