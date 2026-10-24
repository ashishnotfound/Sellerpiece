begin;
create or replace function private.automation_v3_invalidate() returns trigger language plpgsql security definer set search_path='' as $$
declare previous jsonb; current_value jsonb; r jsonb; tenant uuid; product text;
begin
 if tg_op<>'INSERT' then previous:=to_jsonb(old);end if;
 if tg_op<>'DELETE' then current_value:=to_jsonb(new);end if;
 for r in select distinct jsonb_build_object('tenant_id',value->>'tenant_id','product',case tg_table_name when 'products' then value->>'id' when 'cost_history' then value->>'product_id' when 'orders' then value->'data'->>'productId' else null end)
 from jsonb_array_elements(jsonb_build_array(previous,current_value)) where value is distinct from 'null'::jsonb loop
 tenant:=(r->>'tenant_id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||tenant::text,0));
 if current_setting('role',true) in ('anon','authenticated') and not exists(select 1 from public.memberships m join public.account_profiles a on a.user_id=m.user_id where m.tenant_id=tenant and m.user_id=(select auth.uid()) and m.role in ('owner','admin') and a.approval='approved' and (select private.active_seller_session())) then raise exception 'Workspace access denied';end if;
 perform 1 from public.automation_v3_control where tenant_id=tenant and active for update;
 if not found then continue;end if;
 if tg_table_name in ('preferences','credentials','campaigns') then
 update public.automation_v3_control set config_version=config_version+1,generation=generation+1 where tenant_id=tenant;
 else
 product:=r->>'product';
 if product is not null then
 insert into public.automation_v3_listings as target(tenant_id,product_id,version) values(tenant,product,1) on conflict(tenant_id,product_id) do update set version=target.version+1;
 end if;
 end if;
 end loop;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
-- PPC safety now reads authoritative campaign metrics as well as normalized
-- settings. Those inputs must invalidate the same header used at commit.
create trigger automation_v3_campaign_input after insert or update or delete on public.campaigns
for each row execute function private.automation_v3_invalidate();
-- Current-state hydration is separate from cursor history. This function never
-- reads canonical JSON or activates a tenant. A bounded overflow rejects.
create function public.automation_v3_snapshot(p_tenant uuid,p_actor uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h public.automation_v3_control; s jsonb; k text; rows jsonb; versions jsonb; result jsonb;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,false);
 select * into strict h from public.automation_v3_control where tenant_id=p_tenant and active for share;
 s:=h.config||jsonb_build_object('revision',h.generation,'modelHistory','[]'::jsonb,'approvals','[]'::jsonb);
 foreach k in array array['rules','assignments','models','campaigns','adGroups','targets','searchTerms','ppcRules'] loop
   select coalesce(jsonb_agg(data order by sequence),'[]') into rows from
   (select data,sequence from public.automation_v3_records where tenant_id=p_tenant and kind=k order by sequence limit 10001) r;
   if jsonb_array_length(rows)>10000 then raise exception 'Current state capacity exceeded';end if;
   s:=s||jsonb_build_object(k,rows);
 end loop;
 -- Only the latest observation is needed for current decisions. Retained offer
 -- and decision histories remain reachable by the existing indexed cursor RPC.
 select coalesce(jsonb_agg(data order by sequence),'[]') into rows from
 (select distinct on (entity_id) data,sequence from public.automation_v3_records where tenant_id=p_tenant and kind='observations'
 order by entity_id,(data->>'observedAt')::timestamptz desc nulls last,id desc limit 10001) r;
 if jsonb_array_length(rows)>10000 then raise exception 'Observation capacity exceeded';end if;
 s:=s||jsonb_build_object('observations',rows);
 foreach k in array array['proposals','executions'] loop
   select coalesce(jsonb_agg(data order by sequence),'[]') into rows from
   (select data,sequence from public.automation_v3_records where tenant_id=p_tenant and kind=k order by sequence desc limit 50) r;
   s:=s||jsonb_build_object(k,rows);
 end loop;
 select coalesce(jsonb_object_agg(product_id,version),'{}') into versions from
 (select product_id,version from public.automation_v3_listings where tenant_id=p_tenant order by product_id limit 10001) v;
 if (select count(*) from jsonb_object_keys(versions))>10000 then raise exception 'Listing capacity exceeded';end if;
 result:=jsonb_build_object('state',s,'generation',h.generation,'configVersion',h.config_version,'listingVersions',versions,
 'financialRevisions',(select coalesce(jsonb_object_agg(entity_id,revision),'{}') from
 (select m.entity_id,max(coalesce((v.data->'financial'->>'revision')::bigint,(v.data->>'reviewedRevision')::bigint,0)) revision
 from public.automation_v3_records m join public.automation_v3_records v on v.tenant_id=m.tenant_id and v.entity_id=m.entity_id and v.kind in ('models','modelHistory')
 where m.tenant_id=p_tenant and m.kind='models' and coalesce(m.data->'financial','null'::jsonb)='null'::jsonb group by m.entity_id) revisions));
 if octet_length(result::text)>33554432 then raise exception 'Current state capacity exceeded';end if;
 return result;
end $$;
revoke all on function public.automation_v3_snapshot(uuid,uuid) from public,anon,authenticated;
grant execute on function public.automation_v3_snapshot(uuid,uuid) to service_role;
-- Decision contexts contain exact selected histories and all global daily
-- successes. Capacity rejects, never truncates decision evidence. Global PPC
-- entities remain bounded and intact for aggregate budget validation.
create function public.automation_v3_decision_context(p_tenant uuid,p_actor uuid,p_products text[],p_now timestamptz,p_config_only boolean default false) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h public.automation_v3_control; s jsonb; k text; records jsonb; rows jsonb; products jsonb; orders jsonb; costs jsonb; prefs jsonb; versions jsonb; account jsonb; day date; result jsonb; campaigns jsonb;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,false);
 if p_now is null or p_products is null or cardinality(p_products)>100 or cardinality(p_products)<>(select count(distinct x) from unnest(p_products) x)
 or exists(select 1 from unnest(p_products) x where x is null or length(x) not between 1 and 200) then raise exception 'Invalid selected listings';end if;
 select * into strict h from public.automation_v3_control where tenant_id=p_tenant and active for share;
 select data into prefs from public.preferences where tenant_id=p_tenant;
 prefs:=coalesce(prefs,'{"timezone":"Asia/Calcutta","businessName":"Seller workspace","lowStockDays":30}'::jsonb);
 day:=(p_now at time zone coalesce(prefs->>'timezone','Asia/Calcutta'))::date;
 select coalesce(jsonb_agg(data order by id),'[]') into products from public.products where tenant_id=p_tenant and id=any(p_products);
 if jsonb_array_length(products)<>cardinality(p_products) then raise exception 'Listing unavailable';end if;
 select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'id',id,'version',version,'data',data) order by sequence),'[]') into records from
 (select * from public.automation_v3_records where tenant_id=p_tenant and not p_config_only and
 (kind in ('rules','campaigns','adGroups','targets','searchTerms','ppcRules') or entity_id=any(p_products)
 or (kind in ('executions','proposals') and data->>'module'='ppc')
 or (kind='executions' and data->>'status'='Applied (simulation)' and left(data->>'createdAt',10)=(p_now at time zone 'UTC')::date::text))
 order by sequence limit 10001) r;
 if jsonb_array_length(records)>10000 then raise exception 'Decision context capacity exceeded';end if;
 s:=h.config||jsonb_build_object('revision',h.generation);
 foreach k in array array['rules','assignments','models','modelHistory','observations','campaigns','adGroups','targets','searchTerms','ppcRules','proposals','executions','approvals'] loop
 select coalesce(jsonb_agg(value->'data'),'[]') into rows from jsonb_array_elements(records) where value->>'kind'=k;
 s:=s||jsonb_build_object(k,rows);
 end loop;
 select coalesce(jsonb_agg(data order by order_date,id),'[]') into orders from
 (select id,order_date,data from public.orders where tenant_id=p_tenant and data->>'productId'=any(p_products) and order_date between day-179 and least(day,(p_now at time zone 'UTC')::date) order by order_date,id limit 10001) o;
 if jsonb_array_length(orders)>10000 then raise exception 'Order context capacity exceeded';end if;
 select coalesce(jsonb_agg(jsonb_build_object('productId',product_id,'date',effective_date,'cost',unit_cost,'currency',currency)),'[]') into costs from
 (select * from public.cost_history where tenant_id=p_tenant and product_id=any(p_products) order by product_id,effective_date limit 10001) c;
 if jsonb_array_length(costs)>10000 then raise exception 'Cost context capacity exceeded';end if;
 select coalesce(jsonb_agg(jsonb_build_object('productId',product_id,'version',version) order by product_id),'[]') into versions from public.automation_v3_listings where tenant_id=p_tenant and product_id=any(p_products);
 if jsonb_array_length(versions)<>cardinality(p_products) then raise exception 'Listing version unavailable';end if;
 select jsonb_build_object('sellerId',seller_id,'marketplace',marketplace,'revision',updated_at) into account from private.credentials where tenant_id=p_tenant and provider='sp' and seller_id is not null;
 -- Preserve global same-currency daily spend even when approving one campaign.
 -- Selected campaign budgets also need the complete supported 90-day window.
 select coalesce(jsonb_agg(data order by id),'[]') into campaigns from
 (select c.id,c.data||jsonb_build_object('daily',(select coalesce(jsonb_agg(d order by d->>'date'),'[]')
 from jsonb_array_elements(coalesce(c.data->'daily','[]'::jsonb)) d
 where d->>'date'=(p_now at time zone 'UTC')::date::text or
 (c.id in (select value->>'id' from jsonb_array_elements(s->'campaigns') where value->>'productId'=any(p_products))
 and d->>'date' between ((p_now at time zone 'UTC')::date-89)::text and (p_now at time zone 'UTC')::date::text))) data
 from public.campaigns c where c.tenant_id=p_tenant and not p_config_only order by c.id limit 10001) c;
 if jsonb_array_length(campaigns)>10000 then raise exception 'Campaign context capacity exceeded';end if;
 result:=jsonb_build_object('generation',h.generation,'configVersion',h.config_version,'listingVersions',versions,'records',records,
 'workspace',jsonb_build_object('version',1,'mode','live','tenantId',p_tenant,'products',products,'orders',orders,'costPeriods',costs,'preferences',prefs,'repricerAccount',account,
 'events','[]'::jsonb,'expenses','[]'::jsonb,'campaigns',campaigns,'purchaseOrders','[]'::jsonb,'dismissedAlerts','[]'::jsonb,'updatedAt',null,'automation',s),
 'usedRules',(select coalesce(jsonb_agg(r.id),'[]') from public.automation_v3_records r where r.tenant_id=p_tenant and r.kind='rules' and not p_config_only and
 exists(select 1 from public.automation_v3_records a where a.tenant_id=p_tenant and
 ((a.kind='assignments' and a.data->'ruleIds' ? r.id) or (a.kind='proposals' and a.data->>'ruleId'=r.id and a.data->>'status'='Recommended')))));
 if octet_length(result::text)>4194304 then raise exception 'Decision context capacity exceeded';end if;
 return result;
end $$;
-- Pin the exact generation used for global counters and approvals before the
-- original atomic CAS/receipt commit. Independent listing edits retain their
-- existing per-listing concurrency semantics.
create function public.automation_v3_decision_commit(p_tenant uuid,p_actor uuid,p_event uuid,p_intent jsonb,p_generation bigint,p_config_version bigint,p_versions jsonb,p_changes jsonb,p_config jsonb default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h public.automation_v3_control; replay jsonb;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant::text,0));
 select * into strict h from public.automation_v3_control where tenant_id=p_tenant and active for update;
 replay:=public.automation_v3_replay(p_tenant,p_actor,p_event,p_intent);
 if replay is not null then return replay;end if;
 if h.generation is distinct from p_generation then raise exception 'Decision inputs changed; reload';end if;
 return public.automation_v3_commit(p_tenant,p_actor,p_event,p_intent,p_config_version,p_versions,p_changes,p_config);
end $$;
revoke all on function public.automation_v3_decision_context(uuid,uuid,text[],timestamptz,boolean),public.automation_v3_decision_commit(uuid,uuid,uuid,jsonb,bigint,bigint,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.automation_v3_decision_context(uuid,uuid,text[],timestamptz,boolean),public.automation_v3_decision_commit(uuid,uuid,uuid,jsonb,bigint,bigint,jsonb,jsonb,jsonb) to service_role;
-- Configuration audit events are not SKU decisions. All actual repricer
-- decisions retain the original SKU-version, immutable-history and CAS guards.
create or replace function public.automation_v3_commit(p_tenant uuid,p_actor uuid,p_event uuid,p_intent jsonb,p_config_version bigint,p_versions jsonb,p_changes jsonb,p_config jsonb default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h public.automation_v3_control; receipt public.automation_v3_receipts; intent_hash text; r jsonb; current_row public.automation_v3_records;
 key text; entity text; parent_module text; v_kind text; expected bigint; actual bigint; changed int:=0; global_change boolean:=false;
 before_changes int; touched text[]:='{}'; output jsonb:='[]'; versions jsonb; response jsonb;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,true);
 if p_event is null or p_intent is null or octet_length(p_intent::text)>262144 or jsonb_typeof(p_versions) is distinct from 'array' or jsonb_typeof(p_changes) is distinct from 'array'
 or octet_length(jsonb_build_object('intent',p_intent,'versions',p_versions,'changes',p_changes,'config',p_config)::text)>2097152 or octet_length(p_versions::text)>65536 or jsonb_array_length(p_versions)>100 or jsonb_array_length(p_changes)>1000 or octet_length(p_changes::text)>2097152 then raise exception 'Invalid bounded mutation';end if;
 intent_hash:=encode(sha256(convert_to(jsonb_build_object('actor',p_actor,'intent',p_intent)::text,'UTF8')),'hex');
 select * into strict h from public.automation_v3_control where tenant_id=p_tenant and active for update;
 select * into receipt from public.automation_v3_receipts where tenant_id=p_tenant and id=p_event;
 if found then
 if receipt.intent_hash is distinct from intent_hash then raise exception 'Idempotency intent changed';end if;
 return receipt.response;
 end if;
 if h.config_version is distinct from p_config_version then raise exception 'Configuration changed; reload';end if;
 if exists(select 1 from jsonb_array_elements(p_versions) x group by x->>'productId' having count(*)>1) or exists(select 1 from jsonb_array_elements(p_changes) x group by x->>'kind',x->>'id' having count(*)>1) then raise exception 'Duplicate mutation key';end if;
 for r in select value from jsonb_array_elements(p_versions) order by value->>'productId' loop
 if r->>'productId' is null or length(r->>'productId') not between 1 and 200 then raise exception 'Invalid bounded listing key';end if;
 select version into actual from public.automation_v3_listings where tenant_id=p_tenant and product_id=r->>'productId' for update;
 if not found or actual is distinct from (r->>'version')::bigint or not exists(select 1 from public.products where tenant_id=p_tenant and id=r->>'productId') then raise exception 'Listing changed or unavailable';end if;
 end loop;
 if p_config is not null then
 if jsonb_typeof(p_config) is distinct from 'object' or octet_length(p_config::text)>262144 or p_config ?| array['revision','rules','assignments','models','observations','executions','proposals','approvals','modelHistory','campaigns','adGroups','targets','searchTerms','ppcRules'] then raise exception 'Invalid configuration';end if;
 global_change:=p_config is distinct from h.config;
 end if;
 for r in select value from jsonb_array_elements(p_changes) order by case when value->>'kind'='modelHistory' then 0 else 1 end,value->>'kind',value->>'id' loop
 v_kind:=r->>'kind';key:=r->>'id';expected:=(r->>'expectedVersion')::bigint;before_changes:=changed;
 if v_kind is null or v_kind not in ('rules','assignments','models','modelHistory','observations','campaigns','adGroups','targets','searchTerms','ppcRules','proposals','executions','approvals') then raise exception 'Invalid record kind';end if;
 if key is null or length(key) not between 1 and 200 or expected is null or expected<0 then raise exception 'Invalid record version or key';end if;
 select * into current_row from public.automation_v3_records where tenant_id=p_tenant and automation_v3_records.kind=v_kind and id=key for update;
 actual:=case when found then current_row.version else 0 end;
 if r->'data' is null or r->'data'='null'::jsonb then
 if v_kind in ('models','modelHistory','observations','executions','approvals','proposals') then raise exception 'Immutable history';end if;
 if actual is distinct from expected then raise exception 'Record changed';end if;
 if actual>0 then
 entity:=current_row.entity_id;
 if v_kind in ('assignments','models') and not exists(select 1 from jsonb_array_elements(p_versions) v where v->>'productId'=entity) then raise exception 'Listing version required';end if;
 delete from public.automation_v3_records where tenant_id=p_tenant and automation_v3_records.kind=v_kind and id=key;
 changed:=changed+1;output:=output||jsonb_build_array(jsonb_build_object('kind',v_kind,'id',key,'deleted',true));
 if v_kind in ('assignments','models') then touched:=array_append(touched,entity);end if;
 end if;
 else
 if jsonb_typeof(r->'data') is distinct from 'object' or octet_length((r->'data')::text)>262144 then raise exception 'Invalid record data';end if;
 if v_kind in ('proposals','executions') and r->'data' ? 'productId' and r->'data' ? 'entityId' and r->'data'->>'productId' is distinct from r->'data'->>'entityId' then raise exception 'Conflicting record identity';end if;
 entity:=case when v_kind in ('proposals','executions') then r->'data'->>'entityId' else r->'data'->>'productId' end;
 if v_kind='approvals' and actual=0 then
 select x.entity_id,x.data->>'module' into entity,parent_module from public.automation_v3_records x where x.tenant_id=p_tenant and x.kind='proposals' and x.id=r->'data'->>'proposalId';
 if not found then raise exception 'Approval proposal unavailable';end if;
 if parent_module='repricer' and not exists(select 1 from jsonb_array_elements(p_versions) v where v->>'productId'=entity) then raise exception 'Listing version required for approval';end if;
 end if;
 if v_kind in ('assignments','models') and key is distinct from entity then raise exception 'Record identity mismatch';end if;
 if v_kind not in ('assignments','models','modelHistory') and key is distinct from r->'data'->>'id' then raise exception 'Record identity mismatch';end if;
 if v_kind in ('assignments','models','modelHistory','observations') or (v_kind='proposals' and r->'data'->>'module'='repricer') or (v_kind='executions' and r->'data'->>'module'='repricer' and not ((entity='all' and r->'data'->>'action' in ('Controls','Emergency stop')) or r->'data'->>'action' in ('Protect','Remove protection') or (entity='configuration' and r->'data'->>'action' in ('controls','protection','rule','duplicateRule','deleteRule','listingBounds','pauseListings','assignment','financialModel','model')))) then
 if not exists(select 1 from jsonb_array_elements(p_versions) v where v->>'productId'=entity) then raise exception 'Listing version required';end if;
 end if;
 if v_kind in ('modelHistory','observations','executions','approvals') and actual>0 then
 if current_row.data is distinct from r->'data' then raise exception 'Immutable history conflict';end if;
 continue;
 end if;
 if actual is distinct from expected then raise exception 'Record changed';end if;
 if actual=0 or current_row.data is distinct from r->'data' then
 if v_kind='proposals' and actual>0 and (current_row.data-array['status','rejection']) is distinct from ((r->'data')-array['status','rejection']) then raise exception 'Immutable decision explanation';end if;
 insert into public.automation_v3_records as target(tenant_id,kind,id,entity_id,version,data) values(p_tenant,v_kind,key,entity,actual+1,r->'data')
 on conflict(tenant_id,kind,id) do update set version=excluded.version,data=excluded.data,entity_id=excluded.entity_id;
 changed:=changed+1;output:=output||jsonb_build_array(jsonb_build_object('kind',v_kind,'id',key,'data',r->'data','version',actual+1));
 if v_kind in ('assignments','models','observations') then touched:=array_append(touched,entity);end if;
 end if;
 end if;
 if changed>before_changes and v_kind in ('rules','campaigns','adGroups','targets','searchTerms','ppcRules') then global_change:=true;end if;
 end loop;
 -- Only actual input changes invalidate a SKU; proposal/status history is not input.
 update public.automation_v3_listings set version=version+1 where tenant_id=p_tenant and product_id=any(touched);
 update public.automation_v3_control set config=coalesce(p_config,config),config_version=config_version+case when global_change then 1 else 0 end,
 generation=generation+case when changed>0 or global_change then 1 else 0 end,
 collections=(select array_agg(distinct k) from unnest(collections||(select coalesce(array_agg(distinct value->>'kind'),'{}') from jsonb_array_elements(p_changes))) k)
 where tenant_id=p_tenant returning * into h;
 select coalesce(jsonb_object_agg(product_id,version),'{}') into versions from public.automation_v3_listings where tenant_id=p_tenant and product_id in(select value->>'productId' from jsonb_array_elements(p_versions));
 response:=jsonb_build_object('version',3,'generation',h.generation,'configVersion',h.config_version,'listingVersions',versions,'changes',output,'changedRows',changed,'config',case when global_change then h.config else null end);
 insert into public.automation_v3_receipts(tenant_id,id,intent_hash,response) values(p_tenant,p_event,intent_hash,response);
 insert into public.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_v3_mutation',p_event::text);
 return response;
end $$;
commit;
