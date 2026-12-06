BEGIN;

CREATE TABLE pawpal_private.public_chat_state_v2 (
    conversation_id uuid PRIMARY KEY REFERENCES public.chat_conversation(id) ON DELETE CASCADE,
    member_id uuid,
    guest_session_id uuid,
    state jsonb NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE INDEX public_chat_state_v2_expiry ON pawpal_private.public_chat_state_v2(expires_at);
ALTER TABLE pawpal_private.public_chat_state_v2 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pawpal_private.public_chat_state_v2 FROM PUBLIC,anon,authenticated,service_role;
CREATE UNIQUE INDEX public_chat_safety_request_unique ON public.chat_message(conversation_id,(metadata->>'request_id'))
    WHERE sender_type='system' AND metadata->>'type'='public_safety_notice';

CREATE FUNCTION public.read_public_chat_seed_v2(p_conversation uuid,p_auth uuid,p_guest_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public SET statement_timeout='5s' AS $$
DECLARE seed jsonb; previous jsonb;
BEGIN
    IF NOT coalesce(pawpal_private.chat_media_access(p_auth,p_guest_hash,p_conversation,false),false) THEN
        RAISE EXCEPTION 'chat_context_forbidden' USING ERRCODE='42501';
    END IF;
    seed:=public.read_public_chat_seed_with_context(p_conversation,p_auth,p_guest_hash);
    SELECT s.state INTO previous
    FROM pawpal_private.public_chat_state_v2 s JOIN public.chat_conversation c ON c.id=s.conversation_id
    WHERE c.id=p_conversation AND s.expires_at>clock_timestamp()
      AND c.customer_id IS NOT DISTINCT FROM s.member_id AND c.guest_session_id IS NOT DISTINCT FROM s.guest_session_id;
    RETURN seed||jsonb_build_object('state_v2',previous);
END $$;

CREATE FUNCTION pawpal_private.public_chat_issue_labels(p_state jsonb)
RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
    SELECT string_agg(label,', ' ORDER BY priority)
    FROM (VALUES ('medical_emergency','sức khỏe khẩn cấp',1),('special_care','lưu ý sức khỏe',2),
        ('billing_dispute','thanh toán',3),('service_complaint','phản ánh dịch vụ hoặc giao hàng',4)) AS i(category,label,priority)
    WHERE p_state->'issues'->i.category->>'status'='open'
        AND (p_state->'issues'->i.category->>'at')::bigint > (extract(epoch FROM now())*1000)::bigint-1800000;
$$;

CREATE FUNCTION pawpal_private.validate_public_chat_state_v2(p_state jsonb)
RETURNS void LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE key text; item jsonb;
BEGIN
    IF p_state IS NULL OR jsonb_typeof(p_state)<>'object' OR octet_length(p_state::text)>3400
        OR (p_state-ARRAY['version','active','topics','issues'])<>'{}'::jsonb
        OR p_state->'version' IS DISTINCT FROM '2'::jsonb
        OR jsonb_typeof(p_state->'topics') IS DISTINCT FROM 'object'
        OR jsonb_typeof(p_state->'issues') IS DISTINCT FROM 'object'
        OR (p_state->>'active' IS NOT NULL AND NOT (p_state->'topics' ? (p_state->>'active'))) THEN
        RAISE EXCEPTION 'invalid_chat_state_v2' USING ERRCODE='22023';
    END IF;
    FOR key,item IN SELECT * FROM jsonb_each(p_state->'topics') LOOP
        IF key !~ '^(grooming|hotel|taxi|products)(:[12])?$' OR jsonb_typeof(item)<>'object'
            OR (item-ARRAY['at','pet','kg','concern','grooming','price'])<>'{}'::jsonb
            OR coalesce(item->>'at','') !~ '^[0-9]{13}$'
            OR (item ? 'pet' AND coalesce(item->>'pet','') NOT IN ('cat','dog'))
            OR (item ? 'concern' AND coalesce(item->>'concern','') NOT IN ('dryer_anxiety','handling_anxiety'))
            OR (item ? 'grooming' AND (split_part(key,':',1)<>'grooming' OR coalesce(item->>'grooming','') NOT IN ('bath','trim')))
            OR (item ? 'price' AND item->'price' IS DISTINCT FROM 'true'::jsonb)
            OR (item ? 'kg' AND jsonb_typeof(item->'kg') IS DISTINCT FROM 'number') THEN
            RAISE EXCEPTION 'invalid_chat_topic_v2' USING ERRCODE='22023';
        END IF;
        IF item ? 'kg' AND ((item->>'kg')::numeric<=0 OR (item->>'kg')::numeric>200) THEN
            RAISE EXCEPTION 'invalid_chat_weight_v2' USING ERRCODE='22023';
        END IF;
    END LOOP;
    FOR key,item IN SELECT * FROM jsonb_each(p_state->'issues') LOOP
        IF key NOT IN ('medical_emergency','special_care','billing_dispute','service_complaint') OR jsonb_typeof(item)<>'object'
            OR (item-ARRAY['at','status','source'])<>'{}'::jsonb OR coalesce(item->>'at','') !~ '^[0-9]{13}$'
            OR coalesce(item->>'status','') NOT IN ('open','customer_reported_resolved')
            OR coalesce(item->>'source','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
            RAISE EXCEPTION 'invalid_chat_issue_v2' USING ERRCODE='22023';
        END IF;
    END LOOP;
END $$;

CREATE FUNCTION public.post_public_chat_message_v2(p_id uuid,p_conversation uuid,p_expected_at timestamptz,p_auth uuid,p_guest_hash text,p_raw text,p_content text,p_toxic boolean,p_level integer,p_reply text,p_handover boolean,p_understood boolean,p_assets uuid[],p_state jsonb,p_safety text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public SET statement_timeout='5s' AS $$
DECLARE saved uuid; replay boolean; warning text; issue_labels text;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text,55));
    SELECT EXISTS(SELECT 1 FROM public.chat_message WHERE id=p_id) INTO replay;
    saved:=public.post_public_chat_message_media(p_id,p_conversation,p_expected_at,p_auth,p_guest_hash,p_raw,p_content,p_toxic,p_level,p_reply,p_handover,p_understood,p_assets);
    IF replay THEN RETURN saved; END IF;

    PERFORM pawpal_private.validate_public_chat_state_v2(p_state);
    IF p_safety IS NOT NULL THEN
        warning:=CASE p_safety
            WHEN 'person' THEN 'Bạn hãy gọi cấp cứu y tế tại nơi bạn đang ở hoặc nhờ người ở gần gọi giúp ngay. Đừng chờ phản hồi trong chat.'
            WHEN 'pet' THEN 'Bạn hãy liên hệ ngay bác sĩ thú y hoặc cơ sở cấp cứu thú y gần nhất. Đừng chờ phản hồi trong chat.'
        END;
        IF p_reply IS NOT NULL OR warning IS NULL THEN
            RAISE EXCEPTION 'invalid_chat_safety_notice' USING ERRCODE='22023';
        END IF;
        INSERT INTO public.chat_message(conversation_id,sender_type,content,is_toxic,sentiment_score,metadata,created_at)
        VALUES(p_conversation,'system','Cảnh báo an toàn từ PawPal'||chr(10)||warning,false,2,
            jsonb_build_object('type','public_safety_notice','request_id',p_id,'care',p_safety),clock_timestamp());
    END IF;

    IF p_reply IS NOT NULL AND EXISTS(SELECT 1 FROM public.chat_conversation WHERE id=p_conversation AND status='waiting_agent') THEN
        issue_labels:=pawpal_private.public_chat_issue_labels(p_state);
        IF issue_labels IS NOT NULL THEN
            INSERT INTO public.chat_message(conversation_id,sender_type,content,is_toxic,sentiment_score,metadata,created_at)
            VALUES(p_conversation,'system','Vấn đề khách đã nêu khi chuyển hỗ trợ: '||issue_labels||'.',false,2,
                jsonb_build_object('type','public_issue_summary','request_id',p_id),clock_timestamp());
        END IF;
    END IF;

    INSERT INTO pawpal_private.public_chat_state_v2(conversation_id,member_id,guest_session_id,state,expires_at)
    SELECT c.id,c.customer_id,c.guest_session_id,p_state,clock_timestamp()+interval '30 minutes'
    FROM public.chat_conversation c WHERE c.id=p_conversation
    ON CONFLICT(conversation_id) DO UPDATE SET member_id=excluded.member_id,guest_session_id=excluded.guest_session_id,
        state=excluded.state,expires_at=excluded.expires_at;
    IF right(p_id::text,2) IN ('00','01','02','03') THEN
        DELETE FROM pawpal_private.public_chat_state_v2 WHERE conversation_id IN (
            SELECT conversation_id FROM pawpal_private.public_chat_state_v2 WHERE expires_at<clock_timestamp()
            ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
        );
    END IF;
    RETURN saved;
END $$;

CREATE FUNCTION public.set_public_chat_mode_v2(p_conversation uuid,p_auth uuid,p_guest_hash text,p_mode text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public SET statement_timeout='5s' AS $$
DECLARE previous_status text; issue_labels text;
BEGIN
    IF NOT coalesce(pawpal_private.chat_media_access(p_auth,p_guest_hash,p_conversation,false),false) THEN
        RAISE EXCEPTION 'chat_context_forbidden' USING ERRCODE='42501';
    END IF;
    SELECT status INTO previous_status FROM public.chat_conversation WHERE id=p_conversation FOR UPDATE;
    PERFORM public.set_public_chat_mode(p_conversation,p_mode);
    IF p_mode='waiting_agent' AND previous_status<>'waiting_agent' THEN
        SELECT pawpal_private.public_chat_issue_labels(s.state) INTO issue_labels
        FROM pawpal_private.public_chat_state_v2 s JOIN public.chat_conversation c ON c.id=s.conversation_id
        WHERE c.id=p_conversation AND s.expires_at>clock_timestamp() AND c.customer_id IS NOT DISTINCT FROM s.member_id
            AND c.guest_session_id IS NOT DISTINCT FROM s.guest_session_id;
        IF issue_labels IS NOT NULL THEN
            INSERT INTO public.chat_message(conversation_id,sender_type,content,is_toxic,sentiment_score,metadata,created_at)
            VALUES(p_conversation,'system','Vấn đề khách đã nêu khi chuyển hỗ trợ: '||issue_labels||'.',false,2,
                jsonb_build_object('type','public_issue_summary'),clock_timestamp());
        END IF;
    END IF;
END $$;

REVOKE ALL ON FUNCTION pawpal_private.validate_public_chat_state_v2(jsonb),pawpal_private.public_chat_issue_labels(jsonb) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.read_public_chat_seed_v2(uuid,uuid,text),
    public.set_public_chat_mode_v2(uuid,uuid,text,text),
    public.post_public_chat_message_v2(uuid,uuid,timestamptz,uuid,text,text,text,boolean,integer,text,boolean,boolean,uuid[],jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_public_chat_seed_v2(uuid,uuid,text),
    public.set_public_chat_mode_v2(uuid,uuid,text,text),
    public.post_public_chat_message_v2(uuid,uuid,timestamptz,uuid,text,text,text,boolean,integer,text,boolean,boolean,uuid[],jsonb,text) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
