BEGIN;

CREATE TABLE pawpal_private.public_chat_turn_buckets (
    bucket text PRIMARY KEY,
    accepted_at timestamptz[] NOT NULL,
    expires_at timestamptz NOT NULL,
    CHECK (cardinality(accepted_at) <= 60)
);
CREATE INDEX public_chat_turn_buckets_expiry ON pawpal_private.public_chat_turn_buckets(expires_at);

CREATE TABLE pawpal_private.public_chat_turn_requests (
    id uuid PRIMARY KEY,
    conversation_id uuid NOT NULL,
    fingerprint text NOT NULL,
    lease uuid,
    leased_until timestamptz NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE INDEX public_chat_turn_requests_expiry ON pawpal_private.public_chat_turn_requests(expires_at);
REVOKE ALL ON pawpal_private.public_chat_turn_buckets,pawpal_private.public_chat_turn_requests FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.admit_public_chat_turn(p_conversation uuid,p_request uuid,p_ip_hash text,p_fingerprint text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public
SET statement_timeout='2s' SET lock_timeout='1s' AS $$
DECLARE
    at_time timestamptz := clock_timestamp();
    prior pawpal_private.public_chat_turn_requests%ROWTYPE;
    slot uuid := gen_random_uuid();
    ip_key text := 'ip:'||p_ip_hash;
    actor_key text := 'chat:'||p_conversation::text;
    bucket_key text;
    recent_ip timestamptz[];
    recent_actor timestamptz[];
    is_retry boolean;
BEGIN
    IF p_conversation IS NULL OR p_request IS NULL OR p_ip_hash IS NULL OR p_fingerprint IS NULL
       OR p_ip_hash !~ '^[0-9a-f]{64}$' OR p_fingerprint !~ '^[0-9a-f]{64}$' THEN
        RAISE EXCEPTION 'invalid_chat_admission' USING ERRCODE='22023';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtext('pawpal_public_chat_request_v1'),hashtext(p_request::text));
    SELECT * INTO prior FROM pawpal_private.public_chat_turn_requests WHERE id=p_request;
    is_retry := FOUND AND prior.expires_at>at_time;
    IF is_retry THEN
        IF prior.conversation_id<>p_conversation OR prior.fingerprint<>p_fingerprint THEN
            RETURN jsonb_build_object('status','conflict');
        END IF;
        IF prior.leased_until>at_time THEN RETURN jsonb_build_object('status','busy'); END IF;
    ELSE
        -- Lock both buckets in the same order in every instance.
        FOR bucket_key IN SELECT unnest(ARRAY[ip_key,actor_key]) ORDER BY 1 LOOP
            PERFORM pg_advisory_xact_lock(hashtext('pawpal_public_chat_bucket_v1'),hashtext(bucket_key));
        END LOOP;
        SELECT ARRAY(SELECT t FROM unnest(b.accepted_at) t WHERE t>at_time-interval '60 seconds') INTO recent_ip
        FROM pawpal_private.public_chat_turn_buckets b WHERE b.bucket=ip_key;
        SELECT ARRAY(SELECT t FROM unnest(b.accepted_at) t WHERE t>at_time-interval '60 seconds') INTO recent_actor
        FROM pawpal_private.public_chat_turn_buckets b WHERE b.bucket=actor_key;
        IF coalesce(cardinality(recent_ip),0)>=60 OR coalesce(cardinality(recent_actor),0)>=10 THEN
            RETURN jsonb_build_object('status','limited');
        END IF;
        INSERT INTO pawpal_private.public_chat_turn_buckets(bucket,accepted_at,expires_at)
        VALUES(ip_key,array_append(coalesce(recent_ip,'{}'),at_time),at_time+interval '2 minutes'),
              (actor_key,array_append(coalesce(recent_actor,'{}'),at_time),at_time+interval '2 minutes')
        ON CONFLICT(bucket) DO UPDATE SET accepted_at=excluded.accepted_at,expires_at=excluded.expires_at;
    END IF;
    INSERT INTO pawpal_private.public_chat_turn_requests(id,conversation_id,fingerprint,lease,leased_until,expires_at)
    VALUES(p_request,p_conversation,p_fingerprint,slot,at_time+interval '35 seconds',at_time+interval '10 minutes')
    ON CONFLICT(id) DO UPDATE SET conversation_id=excluded.conversation_id,fingerprint=excluded.fingerprint,
        lease=excluded.lease,leased_until=excluded.leased_until,expires_at=excluded.expires_at;
    IF right(p_fingerprint,2) IN ('00','01','02','03') THEN
        DELETE FROM pawpal_private.public_chat_turn_buckets WHERE bucket IN (
            SELECT bucket FROM pawpal_private.public_chat_turn_buckets WHERE expires_at<at_time ORDER BY expires_at LIMIT 250 FOR UPDATE SKIP LOCKED
        );
        DELETE FROM pawpal_private.public_chat_turn_requests WHERE id IN (
            SELECT id FROM pawpal_private.public_chat_turn_requests WHERE expires_at<at_time ORDER BY expires_at LIMIT 250 FOR UPDATE SKIP LOCKED
        );
    END IF;
    RETURN jsonb_build_object('status','admitted','lease',slot);
END $$;

CREATE FUNCTION public.release_public_chat_turn(p_request uuid,p_lease uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public SET statement_timeout='1s' AS $$
    UPDATE pawpal_private.public_chat_turn_requests SET lease=NULL,leased_until=clock_timestamp()
    WHERE id=p_request AND lease=p_lease;
$$;

REVOKE ALL ON FUNCTION public.admit_public_chat_turn(uuid,uuid,text,text),public.release_public_chat_turn(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.admit_public_chat_turn(uuid,uuid,text,text),public.release_public_chat_turn(uuid,uuid) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
