BEGIN;

-- Attach evidence before publishing within the same transaction.
CREATE OR REPLACE FUNCTION public.submit_own_sales_reviews(p_order uuid, p_reviews jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE o public.sales_order; item jsonb; line_id uuid; review_id uuid; stars numeric; content text;
 prior public.review; seen uuid[]:='{}'; result jsonb:='[]';
BEGIN
 SELECT * INTO o FROM public.sales_order WHERE id=p_order FOR UPDATE;
 IF NOT FOUND OR NOT pawpal_private.owns_customer(o.customer_id)
 OR EXISTS(SELECT 1 FROM public.staff WHERE auth_user_id=auth.uid()) THEN RAISE EXCEPTION 'review_owner_required' USING ERRCODE='42501'; END IF;
 IF o.order_status NOT IN ('completed','delivered') THEN RAISE EXCEPTION 'review_requires_received_order' USING ERRCODE='22023'; END IF;
 IF jsonb_typeof(p_reviews) IS DISTINCT FROM 'array' OR jsonb_array_length(p_reviews) NOT BETWEEN 1 AND 100 OR length(p_reviews::text)>350000 THEN RAISE EXCEPTION 'invalid_reviews' USING ERRCODE='22023'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_reviews) LOOP
  line_id:=(item->>'line_id')::uuid;review_id:=(item->>'id')::uuid;stars:=(item->>'rating')::numeric;content:=nullif(regexp_replace(item->>'content','^[[:space:]]+|[[:space:]]+$','','g'),'');
  IF line_id IS NULL OR review_id IS NULL OR line_id=ANY(seen) OR stars IS NULL OR stars::text IN ('NaN','Infinity','-Infinity')
  OR stars NOT BETWEEN 1 AND 5 OR round(stars)<>stars OR coalesce(length(content),0)>3000
  OR NOT EXISTS(SELECT 1 FROM public.sales_order_detail WHERE id=line_id AND order_id=o.id) THEN RAISE EXCEPTION 'invalid_review_line' USING ERRCODE='22023'; END IF;
  seen:=array_append(seen,line_id);
  SELECT * INTO prior FROM public.review WHERE sales_order_detail_id=line_id LIMIT 1;
  IF FOUND THEN
   IF prior.id<>review_id OR prior.rating<>stars OR nullif(regexp_replace(prior.review_content,'^[[:space:]]+|[[:space:]]+$','','g'),'') IS DISTINCT FROM content THEN RAISE EXCEPTION 'review_already_submitted' USING ERRCODE='PT409'; END IF;
   PERFORM pawpal_private.attach_review_media(prior.id,coalesce(item->'media_asset_ids','[]'::jsonb),false);
   result:=result||jsonb_build_array(prior.id);CONTINUE;
  END IF;
  INSERT INTO public.review(id,sales_order_detail_id,rating,review_content,review_status)
  VALUES(review_id,line_id,stars::integer,content,'pending');
  PERFORM pawpal_private.attach_review_media(review_id,coalesce(item->'media_asset_ids','[]'::jsonb),true);
  UPDATE public.review SET review_status='published' WHERE id=review_id;
  result:=result||jsonb_build_array(review_id);
 END LOOP;
 RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION public.submit_own_service_reviews(p_booking uuid, p_reviews jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE a public.appointment; item jsonb; line_id uuid; review_id uuid; stars numeric; content text;
 prior public.review; seen uuid[]:='{}'; result jsonb:='[]';
BEGIN
 SELECT * INTO a FROM public.appointment WHERE id=p_booking FOR UPDATE;
 IF NOT FOUND OR NOT pawpal_private.owns_customer(a.customer_id)
 OR EXISTS(SELECT 1 FROM public.staff WHERE auth_user_id=auth.uid()) THEN RAISE EXCEPTION 'review_owner_required' USING ERRCODE='42501'; END IF;
 IF a.appointment_status<>'completed' THEN RAISE EXCEPTION 'review_requires_completed_service' USING ERRCODE='22023'; END IF;
 IF jsonb_typeof(p_reviews) IS DISTINCT FROM 'array' OR jsonb_array_length(p_reviews) NOT BETWEEN 1 AND 100 OR length(p_reviews::text)>350000 THEN RAISE EXCEPTION 'invalid_reviews' USING ERRCODE='22023'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_reviews) LOOP
  line_id:=(item->>'line_id')::uuid;review_id:=(item->>'id')::uuid;stars:=(item->>'rating')::numeric;content:=nullif(regexp_replace(item->>'content','^[[:space:]]+|[[:space:]]+$','','g'),'');
  IF line_id IS NULL OR review_id IS NULL OR line_id=ANY(seen) OR stars IS NULL OR stars::text IN ('NaN','Infinity','-Infinity')
  OR stars NOT BETWEEN 1 AND 5 OR round(stars)<>stars OR coalesce(length(content),0)>3000
  OR NOT EXISTS(SELECT 1 FROM public.appointment_item WHERE id=line_id AND appointment_id=a.id AND status='completed') THEN RAISE EXCEPTION 'invalid_review_line' USING ERRCODE='22023'; END IF;
  seen:=array_append(seen,line_id);
  SELECT * INTO prior FROM public.review WHERE appointment_item_id=line_id LIMIT 1;
  IF FOUND THEN
   IF prior.id<>review_id OR prior.rating<>stars OR nullif(regexp_replace(prior.review_content,'^[[:space:]]+|[[:space:]]+$','','g'),'') IS DISTINCT FROM content THEN RAISE EXCEPTION 'review_already_submitted' USING ERRCODE='PT409'; END IF;
   PERFORM pawpal_private.attach_review_media(prior.id,coalesce(item->'media_asset_ids','[]'::jsonb),false);
   result:=result||jsonb_build_array(prior.id);CONTINUE;
  END IF;
  INSERT INTO public.review(id,appointment_item_id,rating,review_content,review_status)
  VALUES(review_id,line_id,stars::integer,content,'pending');
  PERFORM pawpal_private.attach_review_media(review_id,coalesce(item->'media_asset_ids','[]'::jsonb),true);
  UPDATE public.review SET review_status='published' WHERE id=review_id;
  result:=result||jsonb_build_array(review_id);
 END LOOP;
 RETURN result;
END $function$;

ALTER TABLE public.review ALTER COLUMN review_status SET DEFAULT 'published';
-- Publish legacy reviews that still meet the sale or service completion rules.
UPDATE public.review r SET review_status='published'
WHERE r.review_status='pending' AND (
 EXISTS (SELECT 1 FROM public.sales_order_detail d JOIN public.sales_order o ON o.id=d.order_id
         WHERE d.id=r.sales_order_detail_id AND o.order_status IN ('completed','delivered'))
 OR EXISTS (SELECT 1 FROM public.appointment_item i JOIN public.appointment a ON a.id=i.appointment_id
            WHERE i.id=r.appointment_item_id AND i.status='completed' AND a.appointment_status='completed')
);

CREATE OR REPLACE FUNCTION public.moderate_admin_service_review(p_request uuid,p_review uuid,p_expected timestamptz,p_status text,p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE actor uuid; r public.review; prior public.audit_log; payload text;
BEGIN
 IF auth.uid() IS NULL OR NOT pawpal_private.has_permission('review.write') OR NOT pawpal_private.has_permission('audit_log.write') THEN RAISE EXCEPTION 'review_moderation_forbidden' USING ERRCODE='42501'; END IF;
 IF p_request IS NULL OR p_review IS NULL OR p_status IS NULL OR p_status NOT IN ('published','hidden') OR coalesce(length(btrim(p_reason)),0) NOT BETWEEN 2 AND 2000 THEN RAISE EXCEPTION 'invalid_review_moderation' USING ERRCODE='22023'; END IF;
 SELECT id INTO actor FROM public.staff WHERE auth_user_id=auth.uid() AND employment_status='active' AND NOT must_change_password;
 IF actor IS NULL THEN RAISE EXCEPTION 'review_moderation_forbidden' USING ERRCODE='42501'; END IF;
 payload:=jsonb_build_object('review',p_review,'status',p_status,'reason',btrim(p_reason))::text;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_request::text,106));
 SELECT * INTO prior FROM public.audit_log WHERE id=p_request;
 IF FOUND THEN
  IF prior.staff_id IS DISTINCT FROM actor OR prior.action<>'MODERATE_SERVICE_REVIEW' OR prior.description IS DISTINCT FROM payload THEN RAISE EXCEPTION 'review_moderation_request_conflict' USING ERRCODE='PT409'; END IF;
  RETURN p_review;
 END IF;
 SELECT * INTO r FROM public.review WHERE id=p_review AND appointment_item_id IS NOT NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'service_review_not_found' USING ERRCODE='P0002'; END IF;
 IF p_expected IS NULL OR r.updated_at IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'review_changed' USING ERRCODE='PT409'; END IF;
 UPDATE public.review SET review_status=p_status,updated_at=clock_timestamp() WHERE id=r.id;
 INSERT INTO public.audit_log(id,staff_id,action,entity_name,entity_id,description) VALUES(p_request,actor,'MODERATE_SERVICE_REVIEW','review',r.id,payload);
 RETURN r.id;
END $$;

NOTIFY pgrst,'reload schema';
COMMIT;
