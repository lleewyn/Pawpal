BEGIN;

DO $$
DECLARE definition text:=pg_get_functiondef('public.get_staff_workspace(text,text,uuid,integer)'::regprocedure);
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
 IF strpos(definition,guard)=0 OR strpos(definition,prioritized_queue)=0 THEN RAISE EXCEPTION 'unexpected_staff_workspace_definition'; END IF;
 EXECUTE replace(replace(definition,guard,''),prioritized_queue,old_queue);
END $$;
DROP FUNCTION pawpal_private.staff_workspace_permissions(text);

CREATE OR REPLACE FUNCTION public.read_admin_chat_raw(p_message_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE result text; actor uuid;
BEGIN
 IF NOT pawpal_private.has_permission('chat_message.read') OR NOT pawpal_private.has_permission('audit_log.write') OR NOT EXISTS(
  SELECT 1 FROM public.staff s JOIN public.staff_role r ON r.staff_id=s.id
  WHERE s.auth_user_id=auth.uid() AND r.role_code IN ('ADMIN','MANAGER')
 ) THEN RAISE EXCEPTION 'chat_forbidden' USING ERRCODE='42501'; END IF;
 SELECT id INTO actor FROM public.staff WHERE auth_user_id=auth.uid();
 SELECT coalesce(raw_content,content) INTO result FROM public.chat_message WHERE id=p_message_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'chat_message_missing' USING ERRCODE='P0002'; END IF;
 INSERT INTO public.audit_log(staff_id,action,entity_name,entity_id,description)
 VALUES(actor,'CHAT_RAW_READ','chat_message',p_message_id,'Xem nguyên văn có kiểm toán');
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.read_admin_chat_raw_bounded(p_message_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public
SET statement_timeout='5s' SET lock_timeout='1s' AS $$
DECLARE result text;
BEGIN
 PERFORM pawpal_private.admit_chat_aux_read('raw');
 result:=public.read_admin_chat_raw(p_message_id);
 IF octet_length(convert_to(to_jsonb(result)::text,'UTF8'))>32768 THEN
  RAISE EXCEPTION 'chat_raw_payload_limit' USING ERRCODE='54000';
 END IF;
 RETURN result;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
