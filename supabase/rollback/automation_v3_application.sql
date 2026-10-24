begin;
-- Roll back each tenant through deactivate_automation_v3 first; it materializes
-- current normalized state. Refuse to remove application support while active.
do $$begin if exists(select 1 from public.automation_v3_control where active) then raise exception 'Deactivate normalized tenants with current-state rollback before removing application support';end if;end$$;
drop function public.automation_v3_snapshot(uuid,uuid);
drop trigger automation_v3_campaign_input on public.campaigns;
drop function public.automation_v3_decision_context(uuid,uuid,text[],timestamptz,boolean);
drop function public.automation_v3_decision_commit(uuid,uuid,uuid,jsonb,bigint,bigint,jsonb,jsonb,jsonb);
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
 if v_kind in ('assignments','models','modelHistory','observations') or (v_kind in ('proposals','executions') and r->'data'->>'module'='repricer') then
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
 if tg_table_name in ('preferences','credentials') then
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
commit;
