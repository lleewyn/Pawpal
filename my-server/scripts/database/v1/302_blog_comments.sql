BEGIN;

CREATE TABLE public.blog_comment (
    id uuid PRIMARY KEY,
    blog_post_id uuid NOT NULL REFERENCES public.blog_post(id) ON DELETE CASCADE,
    customer_id uuid NOT NULL REFERENCES public.customer(id) ON DELETE CASCADE,
    content text NOT NULL CHECK (char_length(btrim(content)) BETWEEN 2 AND 2000),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX blog_comment_post_page_idx ON public.blog_comment (blog_post_id, created_at DESC, id DESC);
CREATE INDEX blog_comment_customer_idx ON public.blog_comment (customer_id);
ALTER TABLE public.blog_comment ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.blog_comment FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.blog_comments_page(
    p_post uuid, p_before_at timestamptz DEFAULT NULL, p_before_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
    SELECT coalesce(jsonb_agg(to_jsonb(row_data) ORDER BY created_at DESC, id DESC), '[]'::jsonb)
    FROM (
        SELECT comment.id, comment.content, comment.created_at,
            CASE WHEN name.parts[cardinality(name.parts)] ~ '^[[:alpha:]][[:alpha:]’''-]{0,29}$' THEN
                name.parts[cardinality(name.parts)] ||
                CASE WHEN cardinality(name.parts) > 1 AND name.parts[1] ~ '^[[:alpha:]]'
                     THEN ' ' || upper(left(name.parts[1], 1)) || '.' ELSE '' END
            END AS display_name
        FROM public.blog_comment comment
        JOIN public.blog_post post ON post.id = comment.blog_post_id
        LEFT JOIN public.customer customer ON customer.id = comment.customer_id AND customer.customer_status = 'active'
        LEFT JOIN public.customer_profile profile ON profile.customer_id = customer.id
        CROSS JOIN LATERAL (
            SELECT regexp_split_to_array(btrim(profile.full_name, E' \t\r\n'), '[[:space:]]+') AS parts
        ) name
        WHERE comment.blog_post_id = p_post
            AND post.status IN ('published', 'da_xuat_ban')
            AND (post.publish_at IS NULL OR post.publish_at <= now())
            AND ((p_before_at IS NULL AND p_before_id IS NULL)
                 OR (comment.created_at, comment.id) < (p_before_at, p_before_id))
        ORDER BY comment.created_at DESC, comment.id DESC
        LIMIT 11
    ) row_data;
$$;

CREATE FUNCTION public.create_blog_comment(p_post uuid, p_id uuid, p_content text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
    author_id uuid := pawpal_private.customer_support_owner();
    message text := regexp_replace(p_content, '^[[:space:]]+|[[:space:]]+$', '', 'g');
    previous public.blog_comment;
BEGIN
    IF p_id IS NULL OR coalesce(char_length(message), 0) NOT BETWEEN 2 AND 2000 THEN
        RAISE EXCEPTION 'invalid_blog_comment' USING ERRCODE = '22023';
    END IF;
    PERFORM 1 FROM public.blog_post
    WHERE id = p_post AND status IN ('published', 'da_xuat_ban')
        AND (publish_at IS NULL OR publish_at <= now())
    FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'blog_post_unavailable' USING ERRCODE = 'P0002';
    END IF;

    INSERT INTO public.blog_comment (id, blog_post_id, customer_id, content)
    VALUES (p_id, p_post, author_id, message)
    ON CONFLICT (id) DO NOTHING;
    IF FOUND THEN RETURN p_id; END IF;

    SELECT * INTO previous FROM public.blog_comment WHERE id = p_id;
    IF previous.customer_id IS DISTINCT FROM author_id OR previous.blog_post_id IS DISTINCT FROM p_post
        OR previous.content IS DISTINCT FROM message THEN
        RAISE EXCEPTION 'blog_comment_conflict' USING ERRCODE = 'PT409';
    END IF;
    RETURN p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.blog_comments_page(uuid, timestamptz, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_blog_comment(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.blog_comments_page(uuid, timestamptz, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_blog_comment(uuid, uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
