BEGIN;
SET LOCAL lock_timeout='2s';
DO $$ DECLARE item record;
BEGIN
 FOR item IN SELECT definition FROM pawpal_private.v310_chat_inbox_backup LOOP EXECUTE item.definition; END LOOP;
END $$;
DROP TABLE pawpal_private.v310_chat_inbox_backup;
DROP FUNCTION public.archive_admin_guest_chat(uuid,uuid,timestamptz);
-- Chats closed during archival stay closed when reverting the inbox feature.
ALTER TABLE public.chat_conversation DROP COLUMN archived_at;
NOTIFY pgrst,'reload schema';
COMMIT;
