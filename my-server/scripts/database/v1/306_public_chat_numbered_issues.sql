BEGIN;

DO $$
DECLARE definition text:=pg_get_functiondef('pawpal_private.validate_public_chat_state_v2(jsonb)'::regprocedure);
 previous text:=$old$key NOT IN ('medical_emergency','special_care','billing_dispute','service_complaint')$old$;
 revised text:=$new$key !~ '^(medical_emergency|special_care|(billing_dispute|service_complaint)(:[12])?)$'$new$;
 anchor text:=$anchor$    FOR key,item IN SELECT * FROM jsonb_each(p_state->'issues') LOOP$anchor$;
 offers text:=$offers$    IF p_state ? 'offers' THEN
        item:=p_state->'offers';
        IF jsonb_typeof(item) IS DISTINCT FROM 'object' OR (item-ARRAY['at','serviceIds'])<>'{}'::jsonb
            OR coalesce(item->>'at','') !~ '^[0-9]{13}$'
            OR jsonb_typeof(item->'serviceIds') IS DISTINCT FROM 'array' THEN
            RAISE EXCEPTION 'invalid_chat_offers_v2' USING ERRCODE='22023';
        END IF;
        IF jsonb_array_length(item->'serviceIds') NOT BETWEEN 2 AND 5
            OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(item->'serviceIds') AS service(id)
                      WHERE id IS NULL OR id !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
            OR (SELECT count(DISTINCT lower(id)) FROM jsonb_array_elements_text(item->'serviceIds') AS service(id))
                <>jsonb_array_length(item->'serviceIds') THEN
            RAISE EXCEPTION 'invalid_chat_offers_v2' USING ERRCODE='22023';
        END IF;
    END IF;
$offers$;
BEGIN
 IF strpos(definition,previous)=0 OR strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'unexpected_chat_state_validator'; END IF;
 definition:=replace(definition,'ARRAY[''version'',''active'',''topics'',''issues'']','ARRAY[''version'',''active'',''topics'',''issues'',''offers'']');
 EXECUTE replace(replace(definition,previous,revised),anchor,offers||anchor);
END $$;

CREATE OR REPLACE FUNCTION pawpal_private.public_chat_issue_labels(p_state jsonb)
RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT string_agg(label||CASE WHEN open_count>1 THEN ' ('||open_count||')' ELSE '' END,', ' ORDER BY priority)
 FROM (
  SELECT i.label,i.priority,count(*) AS open_count
  FROM (VALUES ('medical_emergency','sức khỏe khẩn cấp',1),('special_care','lưu ý sức khỏe',2),
      ('billing_dispute','thanh toán',3),('service_complaint','phản ánh dịch vụ hoặc giao hàng',4)) AS i(category,label,priority)
  JOIN jsonb_each(p_state->'issues') AS issue(key,detail) ON split_part(issue.key,':',1)=i.category
  WHERE issue.detail->>'status'='open'
    AND (issue.detail->>'at')::bigint>(extract(epoch FROM now())*1000)::bigint-1800000
  GROUP BY i.label,i.priority
 ) AS open_issues;
$$;
COMMIT;
