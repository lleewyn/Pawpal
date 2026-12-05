BEGIN;

CREATE TABLE pawpal_private.public_chat_context (
    conversation_id uuid PRIMARY KEY REFERENCES public.chat_conversation(id) ON DELETE CASCADE,
    member_id uuid,
    guest_session_id uuid,
    topic text NOT NULL CHECK (topic IN ('grooming','hotel','taxi','products')),
    pet_type text CHECK (pet_type IN ('cat','dog')),
    weight_kg numeric CHECK (weight_kg>0 AND weight_kg<=200),
    concern text CHECK (concern IN ('dryer_anxiety','handling_anxiety')),
    expires_at timestamptz NOT NULL
);
CREATE INDEX public_chat_context_expiry ON pawpal_private.public_chat_context(expires_at);
REVOKE ALL ON pawpal_private.public_chat_context FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.read_public_chat_seed_with_context(p_conversation uuid,p_auth uuid,p_guest_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public SET statement_timeout='5s' AS $$
DECLARE seed jsonb; state jsonb;
BEGIN
    IF NOT pawpal_private.chat_media_access(p_auth,p_guest_hash,p_conversation,false) THEN
        RAISE EXCEPTION 'chat_context_forbidden' USING ERRCODE='42501';
    END IF;
    seed:=public.read_public_guest_seed(p_conversation);
    SELECT jsonb_strip_nulls(jsonb_build_object('topic',s.topic,'pet',s.pet_type,'kg',s.weight_kg,'concern',s.concern)) INTO state
    FROM pawpal_private.public_chat_context s JOIN public.chat_conversation c ON c.id=s.conversation_id
    WHERE c.id=p_conversation AND s.expires_at>clock_timestamp()
      AND c.customer_id IS NOT DISTINCT FROM s.member_id AND c.guest_session_id IS NOT DISTINCT FROM s.guest_session_id;
    RETURN seed||jsonb_build_object('conversation_state',state);
END $$;

CREATE FUNCTION public.post_public_chat_message_with_context(p_id uuid,p_conversation uuid,p_expected_at timestamptz,p_auth uuid,p_guest_hash text,p_raw text,p_content text,p_toxic boolean,p_level integer,p_reply text,p_handover boolean,p_understood boolean,p_assets uuid[],p_state jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE saved uuid; replay boolean;
BEGIN
    -- The same request lock as post_public_chat_message_media serializes state and idempotency.
    PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text,55));
    SELECT EXISTS(SELECT 1 FROM public.chat_message WHERE id=p_id) INTO replay;
    saved:=public.post_public_chat_message_media(p_id,p_conversation,p_expected_at,p_auth,p_guest_hash,p_raw,p_content,p_toxic,p_level,p_reply,p_handover,p_understood,p_assets);
    IF replay THEN RETURN saved; END IF;
    IF p_state IS NULL THEN
        DELETE FROM pawpal_private.public_chat_context WHERE conversation_id=p_conversation;
    ELSE
        IF jsonb_typeof(p_state)<>'object' OR (p_state-ARRAY['topic','pet','kg','concern'])<>'{}'::jsonb OR length(p_state::text)>256 THEN
            RAISE EXCEPTION 'invalid_public_chat_context' USING ERRCODE='22023';
        END IF;
        INSERT INTO pawpal_private.public_chat_context(conversation_id,member_id,guest_session_id,topic,pet_type,weight_kg,concern,expires_at)
        SELECT c.id,c.customer_id,c.guest_session_id,p_state->>'topic',p_state->>'pet',(p_state->>'kg')::numeric,p_state->>'concern',clock_timestamp()+interval '30 minutes'
        FROM public.chat_conversation c WHERE c.id=p_conversation
        ON CONFLICT(conversation_id) DO UPDATE SET member_id=excluded.member_id,guest_session_id=excluded.guest_session_id,
            topic=excluded.topic,pet_type=excluded.pet_type,weight_kg=excluded.weight_kg,concern=excluded.concern,expires_at=excluded.expires_at;
    END IF;
    IF right(p_id::text,2) IN ('00','01','02','03') THEN
        DELETE FROM pawpal_private.public_chat_context WHERE conversation_id IN (
            SELECT conversation_id FROM pawpal_private.public_chat_context WHERE expires_at<clock_timestamp()
            ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
        );
    END IF;
    RETURN saved;
END $$;

REVOKE ALL ON FUNCTION public.read_public_chat_seed_with_context(uuid,uuid,text),public.post_public_chat_message_with_context(uuid,uuid,timestamptz,uuid,text,text,text,boolean,integer,text,boolean,boolean,uuid[],jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_public_chat_seed_with_context(uuid,uuid,text),public.post_public_chat_message_with_context(uuid,uuid,timestamptz,uuid,text,text,text,boolean,integer,text,boolean,boolean,uuid[],jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
