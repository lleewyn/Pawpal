BEGIN;
DROP FUNCTION public.post_public_chat_message_v2(uuid,uuid,timestamptz,uuid,text,text,text,boolean,integer,text,boolean,boolean,uuid[],jsonb,text);
DROP FUNCTION public.read_public_chat_seed_v2(uuid,uuid,text);
DROP FUNCTION public.set_public_chat_mode_v2(uuid,uuid,text,text);
DROP FUNCTION pawpal_private.validate_public_chat_state_v2(jsonb);
DROP FUNCTION pawpal_private.public_chat_issue_labels(jsonb);
DROP TABLE pawpal_private.public_chat_state_v2;
DROP INDEX public.public_chat_safety_request_unique;
-- Already delivered safety notices remain in conversation history.
NOTIFY pgrst,'reload schema';
COMMIT;
