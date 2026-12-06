BEGIN;
SET LOCAL lock_timeout='2s';

DO $$
DECLARE
 guard_source text:=replace(pg_get_functiondef('pawpal_private.work_guard_rpc(text,jsonb)'::regprocedure),chr(13),'');
 action_source text:=replace(pg_get_functiondef('public.act_admin_chat(uuid,uuid,timestamptz,text,text)'::regprocedure),chr(13),'');
 old_guard text:=$old$  IF fn='act_admin_chat' AND args->>'p_action'='take' THEN
   IF NOT EXISTS(SELECT 1 FROM public.chat_conversation WHERE id=target AND (assigned_staff_id IS NULL OR assigned_staff_id=actor)) THEN
    RAISE EXCEPTION 'work_assignment_required' USING ERRCODE='42501'; END IF;
  ELSIF NOT EXISTS(SELECT 1 FROM public.chat_conversation WHERE id=target AND assigned_staff_id=actor) THEN$old$;
 new_guard text:=$new$  IF NOT (fn='act_admin_chat' AND args->>'p_action' IS NOT DISTINCT FROM 'take')
   AND NOT EXISTS(SELECT 1 FROM public.chat_conversation WHERE id=target AND assigned_staff_id=actor) THEN$new$;
 refresh_permission text:=$permission$
 IF p_action='take' AND NOT pawpal_private.work_is_admin() AND NOT pawpal_private.has_permission('work.chat.handle') THEN
  RAISE EXCEPTION 'work_access_forbidden' USING ERRCODE='42501';
 END IF;$permission$;
 only_waiting text:=$waiting$
 IF p_action='take' AND NOT pawpal_private.work_is_admin()
  AND (conversation.status IS DISTINCT FROM 'waiting_agent' OR conversation.assigned_staff_id IS NOT NULL) THEN
  RAISE EXCEPTION 'staff_chat_take_unavailable' USING ERRCODE='42501';
 END IF;$waiting$;
BEGIN
 new_guard:=replace(new_guard,chr(13),'');
 refresh_permission:=replace(refresh_permission,chr(13),'');
 only_waiting:=replace(only_waiting,chr(13),'');
 IF strpos(guard_source,new_guard)=0 OR strpos(action_source,refresh_permission)=0 OR strpos(action_source,only_waiting)=0 THEN
  RAISE EXCEPTION 'unexpected_staff_chat_take_rollback_definition';
 END IF;
 EXECUTE replace(guard_source,new_guard,replace(old_guard,chr(13),''));
 EXECUTE replace(replace(action_source,refresh_permission,''),only_waiting,'');
END $$;

COMMIT;
