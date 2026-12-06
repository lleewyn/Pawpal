BEGIN;
SET LOCAL lock_timeout='2s';

ALTER TABLE public.chat_conversation ADD COLUMN archived_at timestamptz;
CREATE INDEX chat_conversation_archive_inbox_idx ON public.chat_conversation(updated_at DESC,id DESC) WHERE archived_at IS NOT NULL;

CREATE FUNCTION public.archive_admin_guest_chat(p_request_id uuid,p_conversation_id uuid,p_expected_updated_at timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE actor uuid:=pawpal_private.work_actor(); c public.chat_conversation; prior public.audit_log; payload text;
BEGIN
 IF actor IS NULL OR NOT pawpal_private.work_is_admin() OR NOT pawpal_private.has_permission('chat_conversation.read')
  OR NOT pawpal_private.has_permission('chat_conversation.write') OR NOT pawpal_private.has_permission('audit_log.write') THEN
  RAISE EXCEPTION 'chat_forbidden' USING ERRCODE='42501';
 END IF;
 IF p_request_id IS NULL OR p_conversation_id IS NULL OR p_expected_updated_at IS NULL THEN
  RAISE EXCEPTION 'invalid_chat_archive' USING ERRCODE='22023';
 END IF;
 payload:=jsonb_build_object('conversation_id',p_conversation_id,'action','archive_guest')::text;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_request_id::text,46));
 SELECT * INTO prior FROM public.audit_log WHERE id=p_request_id;
 IF FOUND THEN
  IF prior.action IS DISTINCT FROM 'CHAT_ADMIN_OPERATION' OR prior.staff_id IS DISTINCT FROM actor OR prior.description IS DISTINCT FROM payload THEN
   RAISE EXCEPTION 'chat_request_conflict' USING ERRCODE='PT409';
  END IF;
  RETURN p_request_id;
 END IF;
 SELECT * INTO c FROM public.chat_conversation WHERE id=p_conversation_id FOR UPDATE;
 IF NOT FOUND OR c.updated_at IS DISTINCT FROM p_expected_updated_at THEN RAISE EXCEPTION 'chat_changed' USING ERRCODE='PT409'; END IF;
 IF c.customer_id IS NOT NULL OR c.guest_session_id IS NULL OR c.assigned_staff_id IS NOT NULL OR c.archived_at IS NOT NULL THEN
  RAISE EXCEPTION 'guest_chat_archive_unavailable' USING ERRCODE='PT409';
 END IF;
 UPDATE public.chat_conversation SET archived_at=clock_timestamp(),updated_at=clock_timestamp(),
  status=CASE WHEN c.status IN ('closed','resolved','completed','blocked') THEN c.status ELSE 'closed' END
  WHERE id=c.id;
 INSERT INTO public.audit_log(id,staff_id,action,entity_name,entity_id,description)
  VALUES(p_request_id,actor,'CHAT_ADMIN_OPERATION','chat_conversation',c.id,payload);
 RETURN p_request_id;
END $$;
REVOKE ALL ON FUNCTION public.archive_admin_guest_chat(uuid,uuid,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.archive_admin_guest_chat(uuid,uuid,timestamptz) TO authenticated;

-- Preserve the existing bounded reads, DTO and admission policy.
CREATE TABLE pawpal_private.v310_chat_inbox_backup(signature text PRIMARY KEY,definition text NOT NULL);
REVOKE ALL ON pawpal_private.v310_chat_inbox_backup FROM PUBLIC,anon,authenticated,service_role;
DO $$
DECLARE signature text; original text; revised text;
BEGIN
 FOREACH signature IN ARRAY ARRAY['public.get_admin_chat_inbox_page(text,text,integer)','public.get_admin_chat_inbox_view(text,text,integer)'] LOOP
  original:=pg_get_functiondef(to_regprocedure(signature));
  IF strpos(original,$s$p_filter NOT IN ('all','urgent','active')$s$)=0 THEN RAISE EXCEPTION 'unexpected_chat_inbox_filter'; END IF;
  revised:=replace(original,$s$p_filter NOT IN ('all','urgent','active')$s$,$s$p_filter NOT IN ('all','urgent','active','archived')$s$);
  IF signature LIKE 'public.get_admin_chat_inbox_page%' THEN
   IF strpos(original,$s$c.created_at,c.updated_at,coalesce$s$)=0 OR strpos(original,$s$SELECT c.* FROM base c WHERE (p_filter='all'$s$)=0
    OR strpos(original,$s$'all',(SELECT count(*) FROM base),'urgent'$s$)=0 OR strpos(original,$s$FROM base WHERE can_handoff$s$)=0 THEN
    RAISE EXCEPTION 'unexpected_chat_inbox_projection';
   END IF;
   revised:=replace(revised,$s$c.created_at,c.updated_at,coalesce$s$,$s$c.created_at,c.updated_at,c.archived_at,coalesce$s$);
   revised:=replace(revised,$s$SELECT c.* FROM base c WHERE (p_filter='all'$s$,
    $s$SELECT c.* FROM base c WHERE (c.archived_at IS NOT NULL)=(p_filter='archived') AND (p_filter IN ('all','archived')$s$);
   revised:=replace(revised,$s$'all',(SELECT count(*) FROM base),'urgent'$s$,
    $s$'all',(SELECT count(*) FROM base WHERE archived_at IS NULL),'archived',(SELECT count(*) FROM base WHERE archived_at IS NOT NULL),'urgent'$s$);
   revised:=replace(revised,$s$FROM base WHERE can_handoff$s$,$s$FROM base WHERE archived_at IS NULL AND can_handoff$s$);
  END IF;
  INSERT INTO pawpal_private.v310_chat_inbox_backup VALUES(signature,original);
  EXECUTE revised;
 END LOOP;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
