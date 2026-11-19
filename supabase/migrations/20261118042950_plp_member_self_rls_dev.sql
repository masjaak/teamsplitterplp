-- PLP Supabase DEV: Clerk owner-bound profile READ projection only.
-- No client write grants, no admin access, no production deployment.
-- Clerk JWT role/authentication must be configured separately in Supabase TPA.
BEGIN;
CREATE TABLE IF NOT EXISTS public.plp_member_self_v1(
  convex_id text PRIMARY KEY,
  clerk_user_id text UNIQUE NOT NULL,
  display_name text,
  plp_username text,
  ingame_nickname text NOT NULL,
  main_role text NOT NULL,
  current_rank text NOT NULL,
  participation_status text NOT NULL,
  created_at_ms double precision NOT NULL,
  updated_at_ms double precision NOT NULL,
  source_run_id uuid NOT NULL,
  loaded_at timestamptz NOT NULL DEFAULT now()
);
DO $preflight$
DECLARE n integer; target_count integer; distinct_ids integer;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM plp_migration.import_runs
   WHERE run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
   AND status='imported' AND source_deployment='mellow-ermine-742')
 THEN RAISE EXCEPTION 'PLP source import not reconciled'; END IF;
 SELECT count(*),count(distinct clerk_user_id) INTO n,distinct_ids FROM plp_domain.profiles;
 SELECT count(*) INTO target_count FROM public.plp_member_self_v1;
 IF n<>873 OR distinct_ids<>873 OR target_count<>0
 THEN RAISE EXCEPTION 'PLP DEV profile identity parity preflight failure'; END IF;
END $preflight$;
CREATE INDEX IF NOT EXISTS plp_member_self_v1_clerk_idx ON public.plp_member_self_v1(clerk_user_id);
ALTER TABLE public.plp_member_self_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plp_member_self_v1 FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.plp_member_self_v1 FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.plp_member_self_v1 TO authenticated;
DROP POLICY IF EXISTS plp_member_self_v1_owner_select ON public.plp_member_self_v1;
CREATE POLICY plp_member_self_v1_owner_select
 ON public.plp_member_self_v1
 FOR SELECT TO authenticated
 USING (
  clerk_user_id = (select auth.jwt()->>'sub')
  AND (select auth.jwt()->>'role') = 'authenticated'
  AND (select auth.jwt()->>'sub') IS NOT NULL
 );
INSERT INTO public.plp_member_self_v1(
 convex_id,clerk_user_id,display_name,plp_username,ingame_nickname,
 main_role,current_rank,participation_status,created_at_ms,updated_at_ms,source_run_id
)
SELECT convex_id,clerk_user_id,display_name,plp_username,ingame_nickname,
 main_role,current_rank,participation_status,created_at_ms,updated_at_ms,
 '9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
FROM plp_domain.profiles;
DO $verify$
DECLARE n integer; unique_id_count integer;
BEGIN
 SELECT count(*),count(distinct clerk_user_id) INTO n,unique_id_count
 FROM public.plp_member_self_v1;
 IF n<>873 OR unique_id_count<>873 THEN
  RAISE EXCEPTION 'PLP self profile source parity mismatch'; END IF;
 IF EXISTS (SELECT 1 FROM public.plp_member_self_v1 a
 FULL JOIN plp_domain.profiles b USING(convex_id)
 WHERE a.convex_id IS NULL OR b.convex_id IS NULL
 OR a.clerk_user_id IS DISTINCT FROM b.clerk_user_id
 OR a.updated_at_ms IS DISTINCT FROM b.updated_at_ms)
 THEN RAISE EXCEPTION 'PLP self profile identity mismatch'; END IF;
 IF has_table_privilege('anon','public.plp_member_self_v1','SELECT')
 OR has_table_privilege('authenticated','public.plp_member_self_v1','INSERT')
 OR has_table_privilege('authenticated','public.plp_member_self_v1','UPDATE')
 OR has_table_privilege('authenticated','public.plp_member_self_v1','DELETE')
 THEN RAISE EXCEPTION 'Unsafe self profile grants'; END IF;
END $verify$;
COMMIT;
