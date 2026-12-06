BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

-- Apply the same logistics release for a no-show as for a cancellation.
-- Preserve the existing actor, customer and staff transition guards.
DO $migration$
DECLARE
 definition text := pg_get_functiondef('pawpal_private.sync_service_logistics()'::regprocedure);
 hotel_clause constant text := 'IF NEW.appointment_status=''cancelled'' THEN UPDATE public.hotel_booking';
 taxi_clause constant text := 'status=CASE WHEN NEW.appointment_status IN (''cancelled'',''completed'',''in_progress'')';
BEGIN
 IF strpos(definition, hotel_clause) = 0 OR strpos(definition, taxi_clause) = 0 THEN
  RAISE EXCEPTION 'Unexpected service logistics transition';
 END IF;
 definition := replace(definition, hotel_clause,
  'IF NEW.appointment_status IN (''cancelled'',''no_show'') THEN UPDATE public.hotel_booking');
 definition := replace(definition, taxi_clause,
  'status=CASE WHEN NEW.appointment_status=''no_show'' THEN ''cancelled'' WHEN NEW.appointment_status IN (''cancelled'',''completed'',''in_progress'')');
 EXECUTE definition;
END
$migration$;

DO $migration$
DECLARE
 definition text := pg_get_functiondef('public.get_admin_service_booking_page(jsonb,integer,boolean)'::regprocedure);
 status_filter constant text := $sql$OR status=p_filters->>'status')$sql$;
 cancel_count constant text := $sql$'statCancelledBookings',(SELECT count(*) FROM base WHERE status='cancelled'$sql$;
 export_label constant text := $sql$WHEN 'no_show' THEN 'Không đến'$sql$;
BEGIN
 IF strpos(definition, status_filter) = 0 OR strpos(definition, cancel_count) = 0 OR strpos(definition, export_label) = 0 THEN
  RAISE EXCEPTION 'Unexpected admin booking page status filters';
 END IF;
 definition := replace(definition, status_filter,
  $sql$OR status=p_filters->>'status' OR (p_filters->>'status'='cancelled' AND status IN ('no_show','vang_mat')))$sql$);
 definition := replace(definition, cancel_count,
  $sql$'statCancelledBookings',(SELECT count(*) FROM base WHERE status IN ('cancelled','no_show','vang_mat')$sql$);
 definition := replace(definition, export_label,
  $sql$WHEN 'no_show' THEN 'Đã hủy (Khách không đến)' WHEN 'vang_mat' THEN 'Đã hủy (Khách không đến)'$sql$);
 EXECUTE definition;
END
$migration$;

CREATE FUNCTION pawpal_private.close_unattended_appointments(p_now timestamptz DEFAULT clock_timestamp())
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $function$
DECLARE
 today date := (p_now AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
 previous_midnight timestamptz := (today - 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh';
 midnight timestamptz := today::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh';
 closed integer;
BEGIN
 UPDATE public.appointment a
 SET appointment_status = 'no_show'
 WHERE a.scheduled_start_at >= previous_midnight
   AND a.scheduled_start_at < midnight
   AND a.appointment_status IN ('pending','confirmed','cho_xac_nhan','da_xac_nhan')
   AND a.check_in_time IS NULL
   AND NOT EXISTS (
       SELECT 1 FROM public.appointment_record r
       WHERE r.appointment_id = a.id AND r.record_type = 'intake'
   );
 GET DIAGNOSTICS closed = ROW_COUNT;
 RETURN closed;
END;
$function$;

REVOKE ALL ON FUNCTION pawpal_private.close_unattended_appointments(timestamptz)
 FROM PUBLIC, anon, authenticated, service_role;

-- Supabase pg_cron runs in UTC. 17:00 UTC starts the next day in Vietnam.
SELECT cron.schedule('pawpal-close-unattended-appointments', '0 17 * * *',
 'SELECT pawpal_private.close_unattended_appointments()');

COMMIT;
