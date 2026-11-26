BEGIN;
-- Rooms registration window columns from DEV 20261119160437, needed by
-- plp_admin_dashboard_summary_v1. coalesce keeps any runtime-written value.
ALTER TABLE plp_domain.rooms
  ADD COLUMN IF NOT EXISTS registration_starts_at text,
  ADD COLUMN IF NOT EXISTS registration_auto_close_at text,
  ADD COLUMN IF NOT EXISTS registration_closed_reason text,
  ADD COLUMN IF NOT EXISTS registration_opened_at_ms double precision,
  ADD COLUMN IF NOT EXISTS registration_closed_at_ms double precision;

UPDATE plp_domain.rooms r SET
  registration_starts_at = coalesce(r.registration_starts_at, nullif(d.payload->>'registrationStartsAt','')),
  registration_auto_close_at = coalesce(r.registration_auto_close_at, nullif(d.payload->>'registrationAutoCloseAt','')),
  registration_closed_reason = coalesce(r.registration_closed_reason, nullif(d.payload->>'registrationClosedReason','')),
  registration_opened_at_ms = coalesce(r.registration_opened_at_ms, nullif(d.payload->>'registrationOpenedAt','')::double precision),
  registration_closed_at_ms = coalesce(r.registration_closed_at_ms, nullif(d.payload->>'registrationClosedAt','')::double precision)
FROM plp_runtime.compat_documents d
WHERE d.collection_name = 'rooms' AND d.convex_id = r.convex_id;
COMMIT;
