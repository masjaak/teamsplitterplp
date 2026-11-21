-- DEV-only rollback for the Supabase admin analytics reader and coarse signal.
BEGIN;

DROP TRIGGER IF EXISTS plp_admin_analytics_signal_after_event ON plp_domain.analytics_events;
DROP FUNCTION IF EXISTS plp_runtime.bump_admin_analytics_signal_v1();
DROP FUNCTION IF EXISTS public.plp_admin_analytics_stats_v1(text);
DROP TABLE IF EXISTS public.plp_admin_analytics_signal_v1;

COMMIT;
