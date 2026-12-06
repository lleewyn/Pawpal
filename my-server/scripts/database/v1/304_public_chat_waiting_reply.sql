BEGIN;

CREATE FUNCTION public.post_public_chat_waiting_reply(
    p_id uuid,p_conversation uuid,p_expected_at timestamptz,p_auth uuid,p_guest_hash text,
    p_raw text,p_content text,p_toxic boolean,p_level integer,p_reply text,p_handover boolean,
    p_understood boolean,p_assets uuid[],p_state jsonb,p_state_version integer
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public SET statement_timeout='5s' AS $$
DECLARE replay boolean; saved uuid; previous_status text; updated_at_before timestamptz;
BEGIN
    IF p_id IS NULL OR coalesce(length(btrim(p_reply)),0) NOT BETWEEN 1 AND 16000
        OR p_assets IS DISTINCT FROM '{}'::uuid[] OR p_state_version IS NULL OR p_state_version NOT IN (0,1,2)
        OR p_understood IS NULL THEN
        RAISE EXCEPTION 'invalid_waiting_chat_reply' USING ERRCODE='22023';
    END IF;
    -- Lock in the same order as the existing message writers.
    PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text,55));
    SELECT EXISTS(SELECT 1 FROM public.chat_message WHERE id=p_id) INTO replay;
    IF NOT replay THEN
        SELECT status,updated_at INTO previous_status,updated_at_before
        FROM public.chat_conversation WHERE id=p_conversation FOR UPDATE;
        IF previous_status IS DISTINCT FROM 'waiting_agent' OR updated_at_before IS DISTINCT FROM p_expected_at THEN
            RAISE EXCEPTION 'chat_changed' USING ERRCODE='PT409';
        END IF;
    END IF;
    CASE p_state_version
        WHEN 2 THEN
            saved:=public.post_public_chat_message_v2(p_id,p_conversation,p_expected_at,p_auth,p_guest_hash,
                p_raw,p_content,p_toxic,p_level,NULL,p_handover,p_understood,p_assets,p_state,NULL);
        WHEN 1 THEN
            saved:=public.post_public_chat_message_with_context(p_id,p_conversation,p_expected_at,p_auth,p_guest_hash,
                p_raw,p_content,p_toxic,p_level,NULL,p_handover,p_understood,p_assets,p_state);
        ELSE
            saved:=public.post_public_chat_message_media(p_id,p_conversation,p_expected_at,p_auth,p_guest_hash,
                p_raw,p_content,p_toxic,p_level,NULL,p_handover,p_understood,p_assets);
    END CASE;
    IF replay THEN RETURN saved; END IF;

    INSERT INTO public.chat_message(conversation_id,sender_type,content,is_toxic,sentiment_score,metadata,created_at)
    VALUES(p_conversation,'bot',p_reply,false,2,jsonb_build_object('request_id',p_id,'understood',p_understood),clock_timestamp());
    RETURN saved;
END $$;

REVOKE ALL ON FUNCTION public.post_public_chat_waiting_reply(uuid,uuid,timestamptz,uuid,text,text,text,boolean,integer,text,boolean,boolean,uuid[],jsonb,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.post_public_chat_waiting_reply(uuid,uuid,timestamptz,uuid,text,text,text,boolean,integer,text,boolean,boolean,uuid[],jsonb,integer) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
