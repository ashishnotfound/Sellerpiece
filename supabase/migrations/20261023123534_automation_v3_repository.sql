begin;
-- Dormant repository read path. No activation or backfill occurs in this migration.
create index orders_by_listing_period on public.orders(tenant_id,(data->>'productId'),order_date);
create function public.automation_v3_edit_context(p_tenant uuid,p_actor uuid,p_products text[],p_now timestamptz)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare h public.automation_v3_control; products jsonb; records jsonb; orders jsonb; prefs jsonb; versions jsonb; local_day date;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,true);
 if p_products is null or cardinality(p_products) not between 1 and 100 or cardinality(p_products)<>(select count(distinct x) from unnest(p_products) x)
 or exists(select 1 from unnest(p_products) x where x is null or length(x) not between 1 and 200) or p_now is null then raise exception 'Invalid selected listings';end if;
 -- Pin the version header while reading a consistent decision-input set. Every relevant
 -- writer advances or locks this header before it can commit its input changes.
 select * into strict h from public.automation_v3_control where tenant_id=p_tenant and active for share;
 select coalesce(data,'{"timezone":"Asia/Calcutta","businessName":"Seller workspace","lowStockDays":30}'::jsonb) into prefs from public.preferences where tenant_id=p_tenant;
 prefs:=coalesce(prefs,'{"timezone":"Asia/Calcutta","businessName":"Seller workspace","lowStockDays":30}'::jsonb);
 local_day:=(p_now at time zone coalesce(prefs->>'timezone','Asia/Calcutta'))::date;
 select jsonb_agg(data order by id) into products from public.products where tenant_id=p_tenant and id=any(p_products);
 if coalesce(jsonb_array_length(products),0)<>cardinality(p_products) then raise exception 'Listing unavailable in workspace';end if;
 select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'id',id,'version',version,'data',data) order by sequence),'[]') into records from
 (select * from public.automation_v3_records where tenant_id=p_tenant and (kind='rules' or (kind='assignments' and entity_id=any(p_products))) order by sequence limit 1101) r;
 if jsonb_array_length(records)>1100 then raise exception 'Profile context capacity exceeded';end if;
 -- Enrollment captures the R1 baseline velocity. Fetch all qualifying rows or fail
 -- closed; a result cap must never silently change that baseline.
 select coalesce(jsonb_agg(data order by order_date,id),'[]') into orders from
 (select id,order_date,data from public.orders where tenant_id=p_tenant and data->>'productId'=any(p_products) and order_date between local_day-179 and least(local_day,(p_now at time zone 'UTC')::date) order by order_date,id limit 10001) o;
 if jsonb_array_length(orders)>10000 then raise exception 'Order context capacity exceeded';end if;
 select jsonb_agg(jsonb_build_object('productId',product_id,'version',version) order by product_id) into versions from public.automation_v3_listings where tenant_id=p_tenant and product_id=any(p_products);
 if coalesce(jsonb_array_length(versions),0)<>cardinality(p_products) then raise exception 'Listing version unavailable';end if;
 return jsonb_build_object('tenantId',p_tenant,'configVersion',h.config_version,'generation',h.generation,'config',h.config,'products',products,'records',records,'orders',orders,'preferences',prefs,'listingVersions',versions);
end $$;
create function public.automation_v3_replay(p_tenant uuid,p_actor uuid,p_event uuid,p_intent jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.automation_v3_receipts; hash text;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,true);
 if p_event is null or p_intent is null or octet_length(p_intent::text)>262144 then raise exception 'Invalid intent';end if;
 select * into r from public.automation_v3_receipts where tenant_id=p_tenant and id=p_event;
 if not found then return null;end if;
 hash:=encode(sha256(convert_to(jsonb_build_object('actor',p_actor,'intent',p_intent)::text,'UTF8')),'hex');
 if r.intent_hash is distinct from hash then raise exception 'Idempotency intent changed';end if;
 return r.response;
end $$;
revoke all on function public.automation_v3_edit_context(uuid,uuid,text[],timestamptz),public.automation_v3_replay(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.automation_v3_edit_context(uuid,uuid,text[],timestamptz),public.automation_v3_replay(uuid,uuid,uuid,jsonb) to service_role;
commit;
