BEGIN;
DO $$
DECLARE signature regprocedure; definition text;
 guard text:=$guard$
 IF NOT pawpal_private.work_is_admin() THEN
  RAISE EXCEPTION 'chat_forbidden' USING ERRCODE='42501';
 END IF;$guard$;
BEGIN
 FOREACH signature IN ARRAY ARRAY[
  'public.save_admin_chat_rule(text,uuid,jsonb,jsonb,boolean)'::regprocedure,
  'public.save_admin_chat_benchmark(jsonb)'::regprocedure
 ] LOOP
  definition:=replace(pg_get_functiondef(signature),chr(13),'');
  IF strpos(definition,E'\nBEGIN\n')=0 THEN RAISE EXCEPTION 'unexpected_chat_rule_definition'; END IF;
  EXECUTE replace(definition,E'\nBEGIN\n',E'\nBEGIN'||replace(guard,chr(13),'')||E'\n');
 END LOOP;
END $$;
CREATE FUNCTION public.save_chat_benchmark_expectation(
 p_id uuid,p_expected jsonb,p_sentiment integer,p_handover boolean
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE original jsonb;
BEGIN
 IF NOT pawpal_private.work_is_admin()
  OR NOT pawpal_private.has_permission('chatbot_scenario_matrix.read')
  OR NOT pawpal_private.has_permission('chatbot_scenario_matrix.write')
  OR NOT pawpal_private.has_permission('audit_log.write') THEN
  RAISE EXCEPTION 'chat_forbidden' USING ERRCODE='42501';
 END IF;
 IF p_id IS NULL OR jsonb_typeof(p_expected) IS DISTINCT FROM 'object'
  OR octet_length(p_expected::text)>24000 OR p_sentiment IS NULL
  OR p_sentiment NOT BETWEEN 1 AND 6 OR p_handover IS NULL THEN
  RAISE EXCEPTION 'invalid_benchmark_expectation' USING ERRCODE='22023';
 END IF;
 SELECT to_jsonb(r) INTO original FROM public.chatbot_scenario_matrix r WHERE id=p_id FOR UPDATE;
 IF original IS NULL OR original IS DISTINCT FROM p_expected THEN
  RAISE EXCEPTION 'chat_rule_changed' USING ERRCODE='PT409';
 END IF;
 IF (original->>'expected_sentiment')::integer=p_sentiment AND (original->>'expected_handover')::boolean=p_handover THEN
  RETURN;
 END IF;
 UPDATE public.chatbot_scenario_matrix SET expected_sentiment=p_sentiment,
  expected_handover=p_handover,benchmark_status='pending' WHERE id=p_id;
 INSERT INTO public.audit_log(staff_id,action,entity_name,entity_id,description)
 VALUES(pawpal_private.work_actor(),'CHAT_BENCHMARK_EXPECTATION','chatbot_scenario_matrix',p_id,
  jsonb_build_object('previous_sentiment',original->'expected_sentiment','sentiment',p_sentiment,
    'previous_handover',original->'expected_handover','handover',p_handover)::text);
END $$;
REVOKE ALL ON FUNCTION public.save_chat_benchmark_expectation(uuid,jsonb,integer,boolean) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.save_chat_benchmark_expectation(uuid,jsonb,integer,boolean) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
