BEGIN;
SET LOCAL lock_timeout='5s';

CREATE FUNCTION pawpal_private.staff_workspace_permissions(p_kind text)
RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE p_kind
  WHEN 'self' THEN ARRAY['work.self.read']
  WHEN 'schedule' THEN ARRAY['work.self.read']
  WHEN 'assessment' THEN ARRAY['work.self.read']
  WHEN 'customers' THEN ARRAY['work.customer.read']
  WHEN 'addresses' THEN ARRAY['work.customer.read']
  WHEN 'points' THEN ARRAY['work.customer.read']
  WHEN 'pets' THEN ARRAY['work.pet.read']
  WHEN 'breeds' THEN ARRAY['work.pet.read']
  WHEN 'appointments' THEN ARRAY['work.service.perform']
  WHEN 'service_items' THEN ARRAY['work.service.perform']
  WHEN 'service_records' THEN ARRAY['work.service.perform']
  WHEN 'care_logs' THEN ARRAY['work.service.perform']
  WHEN 'hotel_stays' THEN ARRAY['work.service.perform']
  WHEN 'taxi_trips' THEN ARRAY['work.service.perform']
  WHEN 'services' THEN ARRAY['work.service.perform','work.booking.create']
  WHEN 'service_prices' THEN ARRAY['work.service.perform','work.booking.create']
  WHEN 'hotel_rooms' THEN ARRAY['work.service.perform','work.booking.create']
  WHEN 'taxi_prices' THEN ARRAY['work.service.perform','work.booking.create']
  WHEN 'stock' THEN ARRAY['work.stock.read']
  WHEN 'orders' THEN ARRAY['work.sales.create','work.cashier.collect']
  WHEN 'order_lines' THEN ARRAY['work.sales.create','work.cashier.collect']
  WHEN 'offers' THEN ARRAY['work.sales.create']
  WHEN 'payment_methods' THEN ARRAY['work.cashier.collect']
  WHEN 'chat_queue' THEN ARRAY['work.chat.handle']
  WHEN 'conversations' THEN ARRAY['work.chat.handle']
  WHEN 'messages' THEN ARRAY['work.chat.handle']
  WHEN 'complaints' THEN ARRAY['work.complaint.handle']
  WHEN 'complaint_messages' THEN ARRAY['work.complaint.handle']
 END;
$$;
REVOKE ALL ON FUNCTION pawpal_private.staff_workspace_permissions(text) FROM PUBLIC,anon,authenticated;

-- Preserve the projections and the search predicate updated in migration 281.
DO $$
DECLARE definition text:=pg_get_functiondef('public.get_staff_workspace(text,text,uuid,integer)'::regprocedure);
 anchor text:=$anchor$ IF p_page IS NULL OR p_page NOT BETWEEN 1 AND 1000 OR length(query_text)>120 THEN$anchor$;
 old_queue text:=$queue$WHERE assigned_staff_id IS NULL AND status='waiting_agent' ORDER BY created_at,id$queue$;
 prioritized_queue text:=$queue$WHERE assigned_staff_id IS NULL AND status='waiting_agent' ORDER BY is_urgent DESC NULLS LAST,sla_deadline ASC NULLS LAST,created_at,id$queue$;
 guard text:=$guard$
 IF pawpal_private.staff_workspace_permissions(p_kind) IS NULL THEN
  RAISE EXCEPTION 'unsupported_work_kind' USING ERRCODE='22023';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM unnest(pawpal_private.staff_workspace_permissions(p_kind)) AS required(code)
               WHERE pawpal_private.has_permission(required.code)) THEN
  RAISE EXCEPTION 'work_access_forbidden' USING ERRCODE='42501';
 END IF;
$guard$;
BEGIN
 IF strpos(definition,anchor)=0 OR strpos(definition,guard)>0 OR strpos(definition,old_queue)=0 THEN
  RAISE EXCEPTION 'unexpected_staff_workspace_definition';
 END IF;
 EXECUTE replace(replace(definition,anchor,guard||anchor),old_queue,prioritized_queue);
END $$;

CREATE OR REPLACE FUNCTION public.read_admin_chat_raw_bounded(p_message_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public
SET statement_timeout='5s' SET lock_timeout='1s' AS $$
DECLARE result text; conversation uuid;
BEGIN
 IF NOT pawpal_private.work_is_admin() THEN
  RAISE EXCEPTION 'chat_forbidden' USING ERRCODE='42501';
 END IF;
 PERFORM pawpal_private.admit_chat_aux_read('raw');
 SELECT coalesce(m.raw_content,m.content),m.conversation_id INTO result,conversation
 FROM public.chat_message m WHERE m.id=p_message_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'chat_message_missing' USING ERRCODE='P0002'; END IF;
 IF octet_length(convert_to(to_jsonb(result)::text,'UTF8'))>32768 THEN
  RAISE EXCEPTION 'chat_raw_payload_limit' USING ERRCODE='54000';
 END IF;
 INSERT INTO public.audit_log(staff_id,action,entity_name,entity_id,description)
 VALUES(pawpal_private.work_actor(),'CHAT_RAW_READ','chat_message',p_message_id,
        jsonb_build_object('conversation_id',conversation,'message_id',p_message_id)::text);
 RETURN result;
END $$;

-- Existing callers get the same audited and bounded behavior.
CREATE OR REPLACE FUNCTION public.read_admin_chat_raw(p_message_id uuid)
RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
 SELECT public.read_admin_chat_raw_bounded(p_message_id);
$$;
REVOKE ALL ON FUNCTION public.read_admin_chat_raw_bounded(uuid),public.read_admin_chat_raw(uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.read_admin_chat_raw_bounded(uuid),public.read_admin_chat_raw(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
