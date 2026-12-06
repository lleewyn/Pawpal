BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION pawpal_private.finalize_requested_booking(p_id uuid, p_staff uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE booking public.appointment;
BEGIN
    SELECT * INTO booking FROM public.appointment WHERE id = p_id;
    IF NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(pawpal_private.booking_staff_choices(
            booking.customer_id, pawpal_private.booking_request_details(p_id), p_id
        )) choice
        WHERE choice->>'id' = p_staff::text
    ) THEN
        RAISE EXCEPTION 'preferred_staff_unavailable' USING ERRCODE = 'PT409';
    END IF;

    -- Preserve the assignment and its reserved slot while the appointment awaits approval.
    UPDATE public.appointment
    SET requested_staff_id = NULL, staff_id = p_staff, staff_confirmation_status = 'not_required'
    WHERE id = p_id AND appointment_status = 'pending';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'invalid_booking_transition' USING ERRCODE = '22023';
    END IF;
    UPDATE public.appointment_item SET staff_id = p_staff
    WHERE appointment_id = p_id AND status <> 'cancelled';
END $$;

-- Use the existing staff assignment check, audited status transition and version check.
DO $$
DECLARE
    source text := pg_get_functiondef('pawpal_private.work_guard_rpc(text,jsonb)'::regprocedure);
    old_gate constant text := $old$args->>'p_value' IS DISTINCT FROM 'checked_in'$old$;
    new_gate constant text := $new$coalesce(args->>'p_value','') NOT IN ('checked_in','confirmed')$new$;
    prefix constant text := $prefix$IF fn='update_admin_service_booking' AND (args->>'p_action' IS DISTINCT FROM 'status' OR $prefix$;
BEGIN
    IF strpos(source, prefix || new_gate) > 0 THEN RETURN; END IF;
    IF strpos(source, prefix || old_gate) = 0 THEN
        RAISE EXCEPTION 'Unexpected staff booking action guard';
    END IF;
    EXECUTE replace(source, prefix || old_gate, prefix || new_gate);
END $$;

COMMIT;
