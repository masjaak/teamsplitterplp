-- Disable only the staged runtime surface. Keep additive provenance columns/data.
BEGIN;
DO $guard$
BEGIN
  IF EXISTS (SELECT 1 FROM plp_domain.public_reviews WHERE record_origin='supabase_write') THEN
    RAISE EXCEPTION 'Public review rollback requires review-write reconciliation first';
  END IF;
END $guard$;

DROP TRIGGER IF EXISTS plp_profiles_sync_public_reviews ON plp_domain.profiles;
DROP TRIGGER IF EXISTS plp_public_reviews_sync_public ON plp_domain.public_reviews;
DROP FUNCTION IF EXISTS plp_app.sync_profile_public_reviews_v1();
DROP FUNCTION IF EXISTS plp_app.sync_public_review_changes_v1();
DROP FUNCTION IF EXISTS plp_app.sync_public_review_v1(text);
DROP FUNCTION IF EXISTS public.plp_submit_public_review_v1(jsonb);
DROP FUNCTION IF EXISTS public.plp_public_reviews_admin_v1(text,text,jsonb);
DROP FUNCTION IF EXISTS plp_app.public_review_is_eligible_v1(plp_domain.public_reviews,text);
DROP FUNCTION IF EXISTS plp_app.public_review_admin_status_v1(plp_domain.public_reviews,text);
DROP FUNCTION IF EXISTS plp_app.public_review_security_reason_v1(text,text,text,text);
DROP FUNCTION IF EXISTS plp_app.clean_public_review_text_v1(text,integer);

DO $publication$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime'
    AND schemaname='public' AND tablename='plp_public_reviews_signal_v1') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.plp_public_reviews_signal_v1';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime'
    AND schemaname='public' AND tablename='plp_public_reviews_v1') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.plp_public_reviews_v1';
  END IF;
END $publication$;
DROP TABLE IF EXISTS public.plp_public_reviews_signal_v1;
COMMIT;
