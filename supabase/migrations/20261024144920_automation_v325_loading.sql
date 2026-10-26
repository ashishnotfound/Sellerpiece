begin;
-- UI bootstrap: current shared state, lightweight catalog metadata stays in the
-- existing workspace loader. Financial/offer bodies are listing-detail reads.
create function public.automation_v3_bootstrap(p_tenant uuid,p_actor uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h public.automation_v3_control; s jsonb; k text; rows jsonb; versions jsonb; result jsonb;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,false);
 select * into strict h from public.automation_v3_control where tenant_id=p_tenant and active for share;
 s:=h.config||jsonb_build_object('revision',h.generation,'modelHistory','[]'::jsonb,'approvals','[]'::jsonb,'observations','[]'::jsonb,'models','[]'::jsonb);
 foreach k in array array['rules','assignments','campaigns','adGroups','targets','searchTerms','ppcRules'] loop
  select coalesce(jsonb_agg(data order by sequence),'[]') into rows from
   (select data,sequence from public.automation_v3_records where tenant_id=p_tenant and kind=k order by sequence limit 10001) r;
  if jsonb_array_length(rows)>10000 then raise exception 'Current state capacity exceeded';end if;
  s:=s||jsonb_build_object(k,rows);
 end loop;
 -- PPC only consumes legacy flat estimates. Preserve their exact fields and
 -- invalidated confirmation, never make an omitted reviewed model actionable.
 select coalesce(jsonb_agg((data-'financial')||jsonb_build_object('reviewedRevision',greatest(coalesce((data->'financial'->>'revision')::bigint,0),coalesce((data->>'reviewedRevision')::bigint,0))) order by sequence),'[]') into rows from
 (select m.data,m.sequence from public.automation_v3_records m where m.tenant_id=p_tenant and m.kind='models'
 and exists(select 1 from public.automation_v3_records c where c.tenant_id=p_tenant and c.kind='campaigns' and c.data->>'productId'=m.entity_id) order by m.sequence limit 10001) m;
 if jsonb_array_length(rows)>10000 then raise exception 'Model capacity exceeded';end if;
 s:=s||jsonb_build_object('models',rows);
 foreach k in array array['proposals','executions'] loop
  select coalesce(jsonb_agg(data order by sequence),'[]') into rows from
   (select data,sequence from public.automation_v3_records where tenant_id=p_tenant and kind=k order by sequence desc limit 50) r;
  s:=s||jsonb_build_object(k,rows);
 end loop;
 select coalesce(jsonb_object_agg(product_id,version),'{}') into versions from
 (select product_id,version from public.automation_v3_listings where tenant_id=p_tenant order by product_id limit 10001) v;
 if (select count(*) from jsonb_object_keys(versions))>10000 then raise exception 'Listing capacity exceeded';end if;
 result:=jsonb_build_object('state',s,'generation',h.generation,'configVersion',h.config_version,'listingVersions',versions,'details','lazy','actorId',p_actor);
 if octet_length(result::text)>4194304 then raise exception 'Bootstrap capacity exceeded';end if;
 return result;
end $$;
create function public.automation_v3_details(p_tenant uuid,p_actor uuid,p_products text[]) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h public.automation_v3_control; models jsonb; observations jsonb; versions jsonb; result jsonb;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,false);
 if p_products is null or cardinality(p_products)<1 or cardinality(p_products)>100
 or cardinality(p_products)<>(select count(distinct x) from unnest(p_products) x) then raise exception 'Invalid detail selection (1-100 listings)';end if;
 select * into strict h from public.automation_v3_control where tenant_id=p_tenant and active for share;
 select coalesce(jsonb_object_agg(product_id,version),'{}') into versions from public.automation_v3_listings where tenant_id=p_tenant and product_id=any(p_products);
 if (select count(*) from jsonb_object_keys(versions))<>cardinality(p_products)
 or (select count(*) from public.products where tenant_id=p_tenant and id=any(p_products))<>cardinality(p_products) then raise exception 'Listing unavailable';end if;
 select coalesce(jsonb_agg(data order by entity_id),'[]') into models from public.automation_v3_records where tenant_id=p_tenant and kind='models' and entity_id=any(p_products);
 select coalesce(jsonb_agg(data order by entity_id),'[]') into observations from
 (select distinct on(entity_id) data,entity_id from public.automation_v3_records where tenant_id=p_tenant and kind='observations' and entity_id=any(p_products)
 order by entity_id,(data->>'observedAt')::timestamptz desc nulls last,id desc) o;
 result:=jsonb_build_object('tenantId',p_tenant,'actorId',p_actor,'state',jsonb_build_object('models',models,'observations',observations),
 'generation',h.generation,'configVersion',h.config_version,'listingVersions',versions,
 'financialRevisions',(select coalesce(jsonb_object_agg(entity_id,revision),'{}') from
 (select entity_id,max(coalesce((data->'financial'->>'revision')::bigint,(data->>'reviewedRevision')::bigint,0)) revision
 from public.automation_v3_records where tenant_id=p_tenant and entity_id=any(p_products) and kind in ('models','modelHistory') group by entity_id) revisions));
 if octet_length(result::text)>4194304 then raise exception 'Detail capacity exceeded';end if;
 return result;
end $$;
revoke all on function public.automation_v3_bootstrap(uuid,uuid),public.automation_v3_details(uuid,uuid,text[]) from public,anon,authenticated;
grant execute on function public.automation_v3_bootstrap(uuid,uuid),public.automation_v3_details(uuid,uuid,text[]) to service_role;
commit;
