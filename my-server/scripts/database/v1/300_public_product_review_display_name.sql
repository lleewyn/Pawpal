BEGIN;

CREATE OR REPLACE FUNCTION public.customer_product_reviews(p_product uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC,x.id),'[]'::jsonb) FROM (
  SELECT r.id,r.rating,r.review_content,r.created_at,d.sku_snapshot AS variant_name,
   CASE
    WHEN n.parts[array_length(n.parts,1)] ~ '^[[:alpha:]][[:alpha:]’''-]{0,29}$' THEN
     n.parts[array_length(n.parts,1)] ||
       CASE WHEN cardinality(n.parts)>1 AND n.parts[1] ~ '^[[:alpha:]]'
            THEN ' ' || upper(left(n.parts[1],1)) || '.' ELSE '' END
   END AS customer_display_name,
   (SELECT response_content FROM public.review_response WHERE review_id=r.id ORDER BY updated_at DESC,id LIMIT 1) AS shop_reply
  FROM public.review r JOIN public.sales_order_detail d ON d.id=r.sales_order_detail_id
  JOIN public.product_variant v ON v.id=d.product_variant_id
  JOIN public.sales_order o ON o.id=d.order_id
  LEFT JOIN public.customer c ON c.id=o.customer_id AND c.customer_status='active'
  LEFT JOIN public.customer_profile cp ON cp.customer_id=c.id
  CROSS JOIN LATERAL (SELECT regexp_split_to_array(btrim(cp.full_name, E' \t\r\n'), '[[:space:]]+') AS parts) n
  WHERE v.product_id=p_product AND r.review_status IN ('da_duyet','approved','published')
  ORDER BY r.created_at DESC,r.id LIMIT 500
 ) x
$$;

REVOKE ALL ON FUNCTION public.customer_product_reviews(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.customer_product_reviews(uuid) TO anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
