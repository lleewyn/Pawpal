BEGIN;
DROP FUNCTION public.post_public_chat_waiting_reply(uuid,uuid,timestamptz,uuid,text,text,text,boolean,integer,text,boolean,boolean,uuid[],jsonb,integer);
NOTIFY pgrst,'reload schema';
COMMIT;
