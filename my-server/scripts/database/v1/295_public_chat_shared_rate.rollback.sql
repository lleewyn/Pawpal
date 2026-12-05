BEGIN;
DROP FUNCTION IF EXISTS public.release_public_chat_turn(uuid,uuid);
DROP FUNCTION IF EXISTS public.admit_public_chat_turn(uuid,uuid,text,text);
DROP TABLE IF EXISTS pawpal_private.public_chat_turn_requests;
DROP TABLE IF EXISTS pawpal_private.public_chat_turn_buckets;
NOTIFY pgrst,'reload schema';
COMMIT;
