BEGIN;
SET LOCAL lock_timeout='2s';

DO $$
DECLARE
 guard_source text:=replace(pg_get_functiondef('pawpal_private.work_guard_rpc(text,jsonb)'::regprocedure),chr(13),'');
 action_source text:=replace(pg_get_functiondef('public.act_admin_chat(uuid,uuid,timestamptz,text,text)'::regprocedure),chr(13),'');
 old_guard constant text:=$old$  IF fn='act_admin_chat' AND args->>'p_action'='take' THEN
   IF NOT EXISTS(SELECT 1 FROM public.chat_conversation WHERE id=target AND (assigned_staff_id IS NULL OR assigned_staff_id=actor)) THEN
    RAISE EXCEPTION 'work_assignment_required' USING ERRCODE='42501'; END IF;
  ELSIF NOT EXISTS(SELECT 1 FROM public.chat_conversation WHERE id=target AND assigned_staff_id=actor) THEN$old$;
 new_guard constant text:=$new$  IF NOT (fn='act_admin_chat' AND args->>'p_action' IS NOT DISTINCT FROM 'take')
   AND NOT EXISTS(SELECT 1 FROM public.chat_conversation WHERE id=target AND assigned_staff_id=actor) THEN$new$;
 request_lock constant text:=' PERFORM pg_advisory_xact_lock(hashtextextended(p_request_id::text,46));';
 refresh_permission constant text:=$permission$
 IF p_action='take' AND NOT pawpal_private.work_is_admin() AND NOT pawpal_private.has_permission('work.chat.handle') THEN
  RAISE EXCEPTION 'work_access_forbidden' USING ERRCODE='42501';
 END IF;$permission$;
 after_revision constant text:=$revision$ IF NOT FOUND OR conversation.updated_at IS DISTINCT FROM p_expected_updated_at THEN RAISE EXCEPTION 'chat_changed' USING ERRCODE='PT409'; END IF;$revision$;
 only_waiting constant text:=$waiting$
 IF p_action='take' AND NOT pawpal_private.work_is_admin()
  AND (conversation.status IS DISTINCT FROM 'waiting_agent' OR conversation.assigned_staff_id IS NOT NULL) THEN
  RAISE EXCEPTION 'staff_chat_take_unavailable' USING ERRCODE='42501';
 END IF;$waiting$;
BEGIN
 IF strpos(guard_source,replace(old_guard,chr(13),''))=0
  OR strpos(action_source,request_lock)=0 OR strpos(action_source,after_revision)=0
  OR strpos(action_source,'staff_chat_take_unavailable')>0 THEN
  RAISE EXCEPTION 'unexpected_staff_chat_take_definition';
 END IF;
 -- Preserve the initial row lock. Apply eligibility only to a new action after replay.
 EXECUTE replace(guard_source,replace(old_guard,chr(13),''),replace(new_guard,chr(13),''));
 action_source:=replace(action_source,request_lock,request_lock||replace(refresh_permission,chr(13),''));
 EXECUTE replace(action_source,after_revision,after_revision||replace(only_waiting,chr(13),''));
END $$;

COMMIT;
