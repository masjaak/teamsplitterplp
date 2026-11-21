-- Public live map projection boundary for the migration preview.
-- Current census data is recomputed from typed private sources; the October
-- distributionSnapshots row is used only as the prior-period comparison.
BEGIN;

DO $preflight$
BEGIN
  IF pg_catalog.to_regclass('plp_domain.profiles') IS NULL
    OR pg_catalog.to_regclass('plp_domain.member_database_rows') IS NULL
    OR pg_catalog.to_regclass('plp_domain.signed_users') IS NULL
    OR pg_catalog.to_regclass('plp_domain.distribution_snapshots') IS NULL
    OR pg_catalog.to_regclass('plp_runtime.compat_documents') IS NULL THEN
    RAISE EXCEPTION 'PLP live map source tables are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='plp_domain' AND table_name='profiles'
      AND column_name='membership_deleted_at_ms'
  ) THEN RAISE EXCEPTION 'PLP map profile deletion marker is missing'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='plp_domain' AND table_name='profiles'
      AND column_name='province_normalized'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='plp_domain' AND table_name='profiles'
      AND column_name='city_or_regency_normalized'
  ) THEN RAISE EXCEPTION 'PLP map normalized profile location fields are missing'; END IF;
END
$preflight$;

CREATE TABLE IF NOT EXISTS public.plp_public_distribution_invalidation_v1 (
  id text PRIMARY KEY CHECK (id='current'),
  updated_at_ms double precision NOT NULL CHECK (updated_at_ms>=0)
);
ALTER TABLE public.plp_public_distribution_invalidation_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plp_public_distribution_invalidation_v1 FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.plp_public_distribution_invalidation_v1
  FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.plp_public_distribution_invalidation_v1 TO anon,authenticated;
DROP POLICY IF EXISTS plp_public_distribution_invalidation_v1_select
  ON public.plp_public_distribution_invalidation_v1;
CREATE POLICY plp_public_distribution_invalidation_v1_select
  ON public.plp_public_distribution_invalidation_v1
  FOR SELECT TO anon,authenticated USING (true);
ALTER TABLE public.plp_public_distribution_invalidation_v1 REPLICA IDENTITY FULL;

INSERT INTO public.plp_public_distribution_invalidation_v1(id,updated_at_ms)
VALUES ('current',pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000)
ON CONFLICT(id) DO NOTHING;

CREATE OR REPLACE FUNCTION plp_runtime.public_distribution_snapshot_data_v1(p_data jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $function$
DECLARE
  v_data jsonb;
  v_cities jsonb;
  v_provinces jsonb;
BEGIN
  IF jsonb_typeof(p_data)='object' THEN
    v_data := p_data;
  ELSIF jsonb_typeof(p_data)='string' THEN
    BEGIN
      v_data := (p_data #>> '{}')::jsonb;
    EXCEPTION WHEN others THEN
      RETURN NULL;
    END;
  ELSE
    RETURN NULL;
  END IF;

  SELECT coalesce(jsonb_agg(
    pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'city',item.value->'city',
      'province',item.value->'province',
      'count',CASE WHEN jsonb_typeof(item.value->'count')='number' THEN item.value->'count' END,
      'entityType',CASE WHEN item.value->>'entityType' IN ('kota','kabupaten') THEN item.value->'entityType' END,
      'lat',CASE WHEN jsonb_typeof(item.value->'lat')='number' THEN item.value->'lat' END,
      'lng',CASE WHEN jsonb_typeof(item.value->'lng')='number' THEN item.value->'lng' END,
      'resolved',CASE WHEN jsonb_typeof(item.value->'resolved')='boolean' THEN item.value->'resolved' END,
      'approx',CASE WHEN jsonb_typeof(item.value->'approx')='boolean' THEN item.value->'approx' END,
      'members','[]'::jsonb
    )) ORDER BY item.ordinality
  ),'[]'::jsonb)
  INTO v_cities
  FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(v_data->'cities')='array' THEN v_data->'cities' ELSE '[]'::jsonb END
  ) WITH ORDINALITY AS item(value,ordinality)
  WHERE jsonb_typeof(item.value)='object'
    AND jsonb_typeof(item.value->'city')='string'
    AND jsonb_typeof(item.value->'province')='string'
    AND jsonb_typeof(item.value->'count')='number';

  SELECT coalesce(jsonb_agg(
    pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'province',item.value->'province',
      'count',CASE WHEN jsonb_typeof(item.value->'count')='number' THEN item.value->'count' END
    )) ORDER BY item.ordinality
  ),'[]'::jsonb)
  INTO v_provinces
  FROM jsonb_array_elements(
    CASE WHEN jsonb_typeof(v_data->'provinces')='array' THEN v_data->'provinces' ELSE '[]'::jsonb END
  ) WITH ORDINALITY AS item(value,ordinality)
  WHERE jsonb_typeof(item.value)='object'
    AND jsonb_typeof(item.value->'province')='string'
    AND jsonb_typeof(item.value->'count')='number';

  RETURN jsonb_build_object('cities',v_cities,'provinces',v_provinces);
END
$function$;
REVOKE ALL ON FUNCTION plp_runtime.public_distribution_snapshot_data_v1(jsonb)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION plp_runtime.public_distribution_source_internal_v1()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_member_row_count bigint;
BEGIN
  SELECT count(*) INTO v_member_row_count FROM plp_domain.member_database_rows;
  IF v_member_row_count>5000 THEN
    RAISE EXCEPTION USING ERRCODE='54000',MESSAGE='PLP map member source exceeds the canonical 5000-row bound';
  END IF;

  RETURN (
  WITH signed_user_rows AS (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'clerkUserId',user_row.clerk_user_id,
      'profileId',user_row.profile_id,
      'createdAt',user_row.created_at_ms,
      'updatedAt',user_row.updated_at_ms,
      'lastSeenAt',user_row.last_seen_at_ms
    ) ORDER BY user_row.created_at_ms,user_row.convex_id),'[]'::jsonb) AS rows
    FROM plp_domain.signed_users user_row
  ), profile_rows AS (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      '_id',profile.convex_id,
      'clerkUserId',profile.clerk_user_id,
      'ingameNickname',profile.ingame_nickname,
      'displayName',profile.display_name,
      'name',compat.payload->>'name',
      'plpUsername',profile.plp_username,
      'memberStatus',profile.member_status,
      'moderationStatus',profile.moderation_status,
      'province',profile.province,
      'provinceNormalized',profile.province_normalized,
      'cityOrRegency',profile.city_or_regency,
      'cityOrRegencyNormalized',profile.city_or_regency_normalized,
      'updatedAt',profile.updated_at_ms
    ) ORDER BY coalesce(compat.creation_time_ms,profile.created_at_ms),profile.convex_id),'[]'::jsonb) AS rows
    FROM plp_domain.profiles profile
    LEFT JOIN plp_runtime.compat_documents compat
      ON compat.collection_name='profiles' AND compat.convex_id=profile.convex_id
    WHERE profile.membership_deleted_at_ms IS NULL
  ), member_rows AS (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id',source.convex_id,
      'status',source.status,
      'province',source.province,
      'city',source.city,
      'name',coalesce(nullif(compat.payload->>'name',''),nullif(compat.payload->>'displayName',''),source.display_name),
      'nickname',coalesce(nullif(compat.payload->>'nickname',''),nullif(compat.payload->>'mlbbNickname',''),source.mlbb_nickname),
      'matchedProfileId',source.matched_profile_id,
      'matchedClerkUserId',source.matched_clerk_user_id,
      'updatedAt',source.updated_at_ms
    ) ORDER BY coalesce(compat.creation_time_ms,source.created_at_ms),source.convex_id),'[]'::jsonb) AS rows
    FROM (
      SELECT row_data.*
      FROM plp_domain.member_database_rows row_data
      LEFT JOIN plp_runtime.compat_documents row_compat
        ON row_compat.collection_name='memberDatabaseRows'
        AND row_compat.convex_id=row_data.convex_id
      ORDER BY coalesce(row_compat.creation_time_ms,row_data.created_at_ms),row_data.convex_id
      LIMIT 5000
    ) source
    LEFT JOIN plp_runtime.compat_documents compat
      ON compat.collection_name='memberDatabaseRows' AND compat.convex_id=source.convex_id
  ), previous_snapshot AS (
    SELECT plp_runtime.public_distribution_snapshot_data_v1(source.source_payload->'data') AS data
    FROM plp_domain.distribution_snapshots source
    WHERE source.status='archived'
    ORDER BY coalesce(source.published_at_ms,source.generated_at_ms,source.uploaded_at_ms) DESC,
      source.convex_id DESC
    LIMIT 1
  )
  SELECT jsonb_build_object(
    'signedUsers',signed_user_rows.rows,
    'profiles',profile_rows.rows,
    'memberRows',member_rows.rows,
    'previousData',coalesce(previous_snapshot.data,'null'::jsonb)
  )
  FROM signed_user_rows CROSS JOIN profile_rows CROSS JOIN member_rows
  LEFT JOIN previous_snapshot ON true
  );
END
$function$;
REVOKE ALL ON FUNCTION plp_runtime.public_distribution_source_internal_v1()
  FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA plp_runtime TO service_role;
GRANT EXECUTE ON FUNCTION plp_runtime.public_distribution_source_internal_v1() TO service_role;

CREATE OR REPLACE FUNCTION public.plp_public_distribution_source_v1()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $function$
  SELECT plp_runtime.public_distribution_source_internal_v1()
$function$;
REVOKE ALL ON FUNCTION public.plp_public_distribution_source_v1()
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.plp_public_distribution_source_v1() TO service_role;

CREATE OR REPLACE FUNCTION plp_runtime.invalidate_public_distribution_v1()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
BEGIN
  INSERT INTO public.plp_public_distribution_invalidation_v1(id,updated_at_ms)
  VALUES ('current',pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000)
  ON CONFLICT(id) DO UPDATE SET updated_at_ms=excluded.updated_at_ms;
  RETURN NULL;
END
$function$;
REVOKE ALL ON FUNCTION plp_runtime.invalidate_public_distribution_v1()
  FROM PUBLIC,anon,authenticated,service_role;

DROP TRIGGER IF EXISTS plp_public_distribution_profiles_invalidation
  ON plp_domain.profiles;
CREATE TRIGGER plp_public_distribution_profiles_invalidation
  AFTER INSERT OR UPDATE OR DELETE ON plp_domain.profiles
  FOR EACH STATEMENT EXECUTE FUNCTION plp_runtime.invalidate_public_distribution_v1();
DROP TRIGGER IF EXISTS plp_public_distribution_member_rows_invalidation
  ON plp_domain.member_database_rows;
CREATE TRIGGER plp_public_distribution_member_rows_invalidation
  AFTER INSERT OR UPDATE OR DELETE ON plp_domain.member_database_rows
  FOR EACH STATEMENT EXECUTE FUNCTION plp_runtime.invalidate_public_distribution_v1();
DROP TRIGGER IF EXISTS plp_public_distribution_signed_users_invalidation
  ON plp_domain.signed_users;
CREATE TRIGGER plp_public_distribution_signed_users_invalidation
  AFTER INSERT OR UPDATE OR DELETE ON plp_domain.signed_users
  FOR EACH STATEMENT EXECUTE FUNCTION plp_runtime.invalidate_public_distribution_v1();
DROP TRIGGER IF EXISTS plp_public_distribution_snapshots_invalidation
  ON plp_domain.distribution_snapshots;
CREATE TRIGGER plp_public_distribution_snapshots_invalidation
  AFTER INSERT OR UPDATE OR DELETE ON plp_domain.distribution_snapshots
  FOR EACH STATEMENT EXECUTE FUNCTION plp_runtime.invalidate_public_distribution_v1();

DROP TRIGGER IF EXISTS plp_public_distribution_compat_invalidation
  ON plp_runtime.compat_documents;
CREATE TRIGGER plp_public_distribution_compat_invalidation
  AFTER INSERT OR UPDATE OR DELETE ON plp_runtime.compat_documents
  FOR EACH STATEMENT EXECUTE FUNCTION plp_runtime.invalidate_public_distribution_v1();

DO $publication$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public'
      AND tablename='plp_public_distribution_invalidation_v1'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.plp_public_distribution_invalidation_v1';
  END IF;
END
$publication$;

COMMIT;
