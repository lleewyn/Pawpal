BEGIN;

-- Include eligible queue handlers in the existing opaque invalidation transaction.
DO $$
DECLARE definition text:=replace(pg_get_functiondef('pawpal_private.signal_workspace_change()'::regprocedure),chr(13),'');
 anchor text:=' PERFORM pawpal_private.emit_workspace_signal(users,domain);';
 queue_signal text:=$queue$
 IF TG_TABLE_SCHEMA='public' AND TG_TABLE_NAME='chat_conversation'
    AND ((after_row->>'status'='waiting_agent' AND after_row->>'assigned_staff_id' IS NULL)
      OR (before_row->>'status'='waiting_agent' AND before_row->>'assigned_staff_id' IS NULL)) THEN
  SELECT users||coalesce(array_agg(s.auth_user_id),'{}') INTO users
  FROM public.staff s JOIN auth.users u ON u.id=s.auth_user_id
  JOIN public.staff_role r ON r.staff_id=s.id AND r.role_code='STAFF'
  JOIN public.role_permission p ON p.role_code=r.role_code AND p.permission_code='work.chat.handle'
  WHERE s.employment_status='active' AND NOT s.must_change_password
    AND coalesce(u.banned_until<=now(),true);
 END IF;
$queue$;
BEGIN
 IF strpos(definition,anchor)=0 OR strpos(definition,replace(queue_signal,chr(13),''))>0 THEN
  RAISE EXCEPTION 'unexpected_chat_workspace_signal_definition';
 END IF;
 EXECUTE replace(definition,anchor,replace(queue_signal,chr(13),'')||anchor);
END $$;

COMMIT;
