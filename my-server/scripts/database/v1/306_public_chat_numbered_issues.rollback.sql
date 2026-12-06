BEGIN;
DO $$
DECLARE definition text:=pg_get_functiondef('pawpal_private.validate_public_chat_state_v2(jsonb)'::regprocedure);
 revised text:=$new$key !~ '^(medical_emergency|special_care|(billing_dispute|service_complaint)(:[12])?)$'$new$;
 previous text:=$old$key NOT IN ('medical_emergency','special_care','billing_dispute','service_complaint')$old$;
 offer_check integer:=strpos(definition,'    IF p_state ? ''offers'' THEN');
 issue_loop integer:=strpos(definition,'    FOR key,item IN SELECT * FROM jsonb_each(p_state->''issues'') LOOP');
BEGIN
 IF strpos(definition,revised)=0 OR offer_check=0 OR issue_loop<=offer_check THEN RAISE EXCEPTION 'unexpected_chat_state_validator'; END IF;
 definition:=overlay(definition placing '' from offer_check for issue_loop-offer_check);
 definition:=replace(definition,'ARRAY[''version'',''active'',''topics'',''issues'',''offers'']','ARRAY[''version'',''active'',''topics'',''issues'']');
 EXECUTE replace(definition,revised,previous);
END $$;

CREATE OR REPLACE FUNCTION pawpal_private.public_chat_issue_labels(p_state jsonb)
RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT string_agg(label,', ' ORDER BY priority)
 FROM (VALUES ('medical_emergency','sức khỏe khẩn cấp',1),('special_care','lưu ý sức khỏe',2),
     ('billing_dispute','thanh toán',3),('service_complaint','phản ánh dịch vụ hoặc giao hàng',4)) AS i(category,label,priority)
 WHERE p_state->'issues'->i.category->>'status'='open'
   AND (p_state->'issues'->i.category->>'at')::bigint>(extract(epoch FROM now())*1000)::bigint-1800000;
$$;
COMMIT;
