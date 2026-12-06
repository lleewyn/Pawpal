BEGIN;
DO $$
DECLARE signature regprocedure; definition text;
 guard text:=$guard$
 IF NOT pawpal_private.work_is_admin() THEN
  RAISE EXCEPTION 'chat_forbidden' USING ERRCODE='42501';
 END IF;$guard$;
BEGIN
 guard:=replace(guard,chr(13),'');
 FOREACH signature IN ARRAY ARRAY[
  'public.save_admin_chat_rule(text,uuid,jsonb,jsonb,boolean)'::regprocedure,
  'public.save_admin_chat_benchmark(jsonb)'::regprocedure
 ] LOOP
  definition:=pg_get_functiondef(signature);
  IF strpos(definition,guard)=0 THEN RAISE EXCEPTION 'unexpected_chat_rule_definition'; END IF;
  EXECUTE replace(definition,guard,'');
 END LOOP;
END $$;
DROP FUNCTION public.save_chat_benchmark_expectation(uuid,jsonb,integer,boolean);
NOTIFY pgrst,'reload schema';
COMMIT;
