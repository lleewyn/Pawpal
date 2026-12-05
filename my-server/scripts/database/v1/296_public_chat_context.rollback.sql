BEGIN;
DROP FUNCTION IF EXISTS public.post_public_chat_message_with_context(uuid,uuid,timestamptz,uuid,text,text,text,boolean,integer,text,boolean,boolean,uuid[],jsonb);
DROP FUNCTION IF EXISTS public.read_public_chat_seed_with_context(uuid,uuid,text);
DROP TABLE IF EXISTS pawpal_private.public_chat_context;
NOTIFY pgrst,'reload schema';
COMMIT;
