begin;
-- Additive, dormant until explicit per-tenant activation. Never auto-enroll users.
create table public.automation_v3_control(
 tenant_id uuid primary key references public.tenants(id) on delete cascade,
 active boolean not null default true, config_version bigint not null default 1,
 generation bigint not null, config jsonb not null, collections text[] not null,
 activated_at timestamptz not null default now()
);
create table public.automation_v3_archive(
 tenant_id uuid primary key references public.tenants(id) on delete cascade,
 source_revision bigint not null, source_hash text not null, data jsonb not null,
 created_at timestamptz not null default now()
);
create table public.automation_v3_records(
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 kind text not null check(kind in ('rules','assignments','models','modelHistory','observations','campaigns','adGroups','targets','searchTerms','ppcRules','proposals','executions','approvals')),
 id text not null check(length(id) between 1 and 200), entity_id text,
 version bigint not null default 1 check(version>0), data jsonb not null check(jsonb_typeof(data)='object'),
 sequence bigint generated always as identity, primary key(tenant_id,kind,id)
);
create index automation_v3_entity on public.automation_v3_records(tenant_id,kind,entity_id,sequence desc);
create index automation_v3_page on public.automation_v3_records(tenant_id,kind,sequence desc);
create table public.automation_v3_listings(
 tenant_id uuid not null references public.tenants(id) on delete cascade, product_id text not null, version bigint not null,
 primary key(tenant_id,product_id)
);
create table public.automation_v3_receipts(
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 id uuid not null, intent_hash text not null, response jsonb not null,
 created_at timestamptz not null default now(), primary key(tenant_id,id)
);
create function private.automation_v3_authorize(p_tenant uuid,p_actor uuid,p_write boolean) returns void
language plpgsql security invoker set search_path='' as $$begin
 if not exists(select 1 from public.memberships m join public.account_profiles a on a.user_id=m.user_id
 where m.tenant_id=p_tenant and m.user_id=p_actor and a.approval='approved' and (not p_write or m.role in ('owner','admin'))) then raise exception 'Workspace access denied';end if;
end $$;
create function private.automation_v3_key(p_kind text,p_data jsonb,p_ordinal bigint) returns text
language sql immutable security invoker set search_path='' as $$select case
 when p_kind in ('models','assignments') then p_data->>'productId'
 when p_kind='modelHistory' then 'legacy-'||p_ordinal::text else p_data->>'id' end$$;
create function public.automation_v3_export(p_tenant uuid,p_actor uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h public.automation_v3_control; s jsonb; k text;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,false);
 select * into strict h from public.automation_v3_control where tenant_id=p_tenant and active;
 s:=h.config||jsonb_build_object('revision',h.generation);
 foreach k in array h.collections loop
 s:=s||jsonb_build_object(k,(select coalesce(jsonb_agg(data order by sequence),'[]'::jsonb) from public.automation_v3_records where tenant_id=p_tenant and kind=k));
 end loop;return s;
end $$;
create function public.activate_automation_v3(p_tenant uuid,p_actor uuid,p_expected bigint,p_backup_hash text) returns void
language plpgsql security invoker set search_path='' as $$
declare s jsonb; actual bigint; hash text; k text; projection_table text; conflict boolean; r jsonb; n bigint; key text; fields text[]:=array['rules','assignments','models','modelHistory','observations','campaigns','adGroups','targets','searchTerms','ppcRules','proposals','executions','approvals']; present text[]:='{}';
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant::text,0));
 select data,revision into strict s,actual from public.automation_state where tenant_id=p_tenant for update;
 hash:=encode(sha256(convert_to(s::text,'UTF8')),'hex');
 if actual is distinct from p_expected or p_backup_hash is distinct from hash then raise exception 'Verified backup hash or source revision changed';end if;
 if exists(select 1 from public.automation_v3_control where tenant_id=p_tenant) then raise exception 'Already initialized';end if;
 if octet_length(s::text)>67108864 or jsonb_typeof(s) is distinct from 'object' then raise exception 'Unsupported activation size or shape';end if;
 foreach k in array fields loop
 if s ? k then
 if jsonb_typeof(s->k) is distinct from 'array' then raise exception 'Invalid legacy collection %',k;end if;
 present:=array_append(present,k);
 for r,n in select value,ordinality from jsonb_array_elements(s->k) with ordinality loop
 key:=private.automation_v3_key(k,r,n);
 if k in ('observations','executions','approvals') then
 projection_table:=case k when 'observations' then 'competitor_observations' when 'executions' then 'automation_execution_logs' else 'seller_approvals' end;
 execute format('select exists(select 1 from public.%I where tenant_id=$1 and id=$2 and data is distinct from $3)',projection_table) into conflict using p_tenant,key,r;
 if conflict then raise exception 'Conflicting immutable legacy projection in %',k;end if;
 end if;
 if jsonb_typeof(r) is distinct from 'object' or key is null or length(key) not between 1 and 200 or octet_length(r::text)>262144 then raise exception 'Invalid legacy record in %',k;end if;
 if k in ('proposals','executions') and r ? 'productId' and r ? 'entityId' and r->>'productId' is distinct from r->>'entityId' then raise exception 'Conflicting record identity';end if;
 insert into public.automation_v3_records(tenant_id,kind,id,entity_id,data) values(p_tenant,k,key,case when k in ('proposals','executions') then r->>'entityId' else r->>'productId' end,r);
 end loop;
 end if;end loop;
 if (select count(*) from public.automation_v3_records where tenant_id=p_tenant)>100000 then raise exception 'Activation record limit exceeded';end if;
 insert into public.automation_v3_archive(tenant_id,source_revision,source_hash,data) values(p_tenant,actual,hash,s);
 insert into public.automation_v3_control(tenant_id,generation,config,collections) values(p_tenant,actual,s-fields-'revision',present);
 insert into public.automation_v3_listings(tenant_id,product_id,version) select p_tenant,id,actual from public.products where tenant_id=p_tenant;
 if public.automation_v3_export(p_tenant,p_actor) is distinct from s then raise exception 'Activation round-trip mismatch';end if;
 insert into public.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_v3_activated',hash);
end $$;
create function private.automation_v3_legacy_fence() returns trigger language plpgsql security invoker set search_path='' as $$
declare old_tenant uuid; new_tenant uuid;begin
 if tg_op<>'INSERT' then old_tenant:=old.tenant_id;end if;
 if tg_op<>'DELETE' then new_tenant:=new.tenant_id;end if;
 if tg_op='DELETE' and pg_trigger_depth()>1 then return old;end if;
 if exists(select 1 from public.automation_v3_control where tenant_id in(old_tenant,new_tenant) and active) then raise exception 'Automation uses normalized persistence';end if;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
create trigger automation_v3_legacy_fence before insert or update or delete on public.automation_state for each row execute function private.automation_v3_legacy_fence();
-- RLS complements existing membership/session policies; clients have no write grant.
do $$declare t text;begin foreach t in array array['automation_v3_control','automation_v3_archive','automation_v3_records','automation_v3_listings','automation_v3_receipts'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 execute format('grant select,insert,update,delete on public.%I to service_role',t);
 if t not in ('automation_v3_archive','automation_v3_receipts') then
 execute format('grant select on public.%I to authenticated',t);
 execute format('create policy tenant_read on public.%I for select to authenticated using(exists(select 1 from public.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',t,t);
 end if;
 end loop;end $$;
revoke all on sequence public.automation_v3_records_sequence_seq from public,anon,authenticated,service_role;
grant usage,select on sequence public.automation_v3_records_sequence_seq to service_role;
revoke all on function private.automation_v3_authorize(uuid,uuid,boolean),private.automation_v3_key(text,jsonb,bigint),private.automation_v3_legacy_fence(),public.activate_automation_v3(uuid,uuid,bigint,text),public.automation_v3_export(uuid,uuid) from public,anon,authenticated;
grant execute on function private.automation_v3_authorize(uuid,uuid,boolean),private.automation_v3_key(text,jsonb,bigint),private.automation_v3_legacy_fence(),public.activate_automation_v3(uuid,uuid,bigint,text),public.automation_v3_export(uuid,uuid) to service_role;
create function public.automation_v3_commit(p_tenant uuid,p_actor uuid,p_event uuid,p_intent jsonb,p_config_version bigint,p_versions jsonb,p_changes jsonb,p_config jsonb default null) returns jsonb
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
revoke all on function public.automation_v3_commit(uuid,uuid,uuid,jsonb,bigint,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.automation_v3_commit(uuid,uuid,uuid,jsonb,bigint,jsonb,jsonb,jsonb) to service_role;

create function private.automation_v3_immutable() returns trigger language plpgsql security invoker set search_path='' as $$begin
 if tg_table_name='automation_v3_receipts' then
 if tg_op='DELETE' and pg_trigger_depth()>1 then return old;end if;
 raise exception 'Immutable mutation receipt';
 end if;
 if tg_op='DELETE' then
 if pg_trigger_depth()>1 then return old;end if;
 if tg_table_name='automation_v3_archive' or old.kind in ('models','observations','modelHistory','executions','approvals','proposals') then raise exception 'Immutable history';end if;return old;
 end if;
 if tg_table_name='automation_v3_archive' then raise exception 'Immutable migration archive';end if;
 if new.tenant_id is distinct from old.tenant_id or new.kind is distinct from old.kind or new.id is distinct from old.id or new.entity_id is distinct from old.entity_id then raise exception 'Immutable record identity';end if;
 if old.kind in ('observations','modelHistory','executions','approvals') and to_jsonb(new) is distinct from to_jsonb(old) then raise exception 'Immutable history';end if;
 if old.kind='proposals' and (new.kind is distinct from old.kind or new.id is distinct from old.id or new.entity_id is distinct from old.entity_id or (new.data-array['status','rejection']) is distinct from (old.data-array['status','rejection'])) then raise exception 'Immutable decision explanation';end if;
 return new;
end $$;
create trigger automation_v3_archive_immutable before update or delete on public.automation_v3_archive for each row execute function private.automation_v3_immutable();
create trigger automation_v3_history_immutable before update or delete on public.automation_v3_records for each row execute function private.automation_v3_immutable();
create trigger automation_v3_receipt_immutable before update or delete on public.automation_v3_receipts for each row execute function private.automation_v3_immutable();
revoke update,delete on public.automation_v3_receipts from service_role;
-- Private trigger privilege is limited to counters derived from already-authorized rows.
-- It cannot be called as an ordinary function and checks authenticated writers again.
create function private.automation_v3_invalidate() returns trigger language plpgsql security definer set search_path='' as $$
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
create trigger automation_v3_product_input after insert or update or delete on public.products for each row execute function private.automation_v3_invalidate();
create trigger automation_v3_cost_input after insert or update or delete on public.cost_history for each row execute function private.automation_v3_invalidate();
create trigger automation_v3_order_input after insert or update or delete on public.orders for each row execute function private.automation_v3_invalidate();
create trigger automation_v3_preferences_input after insert or update or delete on public.preferences for each row execute function private.automation_v3_invalidate();
create trigger automation_v3_account_input after insert or update or delete on private.credentials for each row execute function private.automation_v3_invalidate();
create function public.automation_v3_page(p_tenant uuid,p_actor uuid,p_kind text,p_before bigint default null,p_limit int default 50,p_entity text default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare items jsonb; cursor text; h public.automation_v3_control;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,false);
 if p_limit is null or p_limit not between 1 and 100 or p_before<=0 or length(p_entity)>200 then raise exception 'Invalid history page';end if;
 if p_kind is null or p_kind not in ('rules','assignments','models','modelHistory','observations','campaigns','adGroups','targets','searchTerms','ppcRules','proposals','executions','approvals') then raise exception 'Invalid page kind';end if;
 select * into strict h from public.automation_v3_control where tenant_id=p_tenant and active;
 with rows as(select id,version,data,sequence from public.automation_v3_records where tenant_id=p_tenant and kind=p_kind and (p_entity is null or entity_id=p_entity) and (p_before is null or sequence<p_before) order by sequence desc limit p_limit+1),
 numbered as(select *,row_number() over(order by sequence desc) n from rows)
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'version',version,'data',data,'sequence',sequence::text) order by sequence desc) filter(where n<=p_limit),'[]'::jsonb),case when count(*)>p_limit then min(sequence) filter(where n<=p_limit)::text else null end into items,cursor from numbered;
 return jsonb_build_object('items',items,'nextCursor',cursor,'configVersion',h.config_version);
end $$;
create function public.deactivate_automation_v3(p_tenant uuid,p_actor uuid,p_generation bigint) returns void
language plpgsql security invoker set search_path='' as $$
declare h public.automation_v3_control; s jsonb; actual bigint; hash text; archive public.automation_v3_archive;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,true);
 select * into strict h from public.automation_v3_control where tenant_id=p_tenant and active for update;
 if h.generation is distinct from p_generation then raise exception 'Normalized state changed';end if;
 select revision,encode(sha256(convert_to(data::text,'UTF8')),'hex') into strict actual,hash from public.automation_state where tenant_id=p_tenant for update;
 select * into strict archive from public.automation_v3_archive where tenant_id=p_tenant;
 if actual is distinct from archive.source_revision or hash is distinct from archive.source_hash then raise exception 'Archived legacy source changed';end if;
 s:=public.automation_v3_export(p_tenant,p_actor)||jsonb_build_object('revision',actual+1);
 update public.automation_v3_control set active=false where tenant_id=p_tenant;
 perform public.save_automation_state(p_tenant,actual,s,p_actor);
 if (select data from public.automation_state where tenant_id=p_tenant) is distinct from s then raise exception 'Rollback materialization mismatch';end if;
 insert into public.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_v3_deactivated',h.generation::text);
end $$;
revoke all on function private.automation_v3_immutable(),private.automation_v3_invalidate(),public.automation_v3_page(uuid,uuid,text,bigint,int,text),public.deactivate_automation_v3(uuid,uuid,bigint) from public,anon,authenticated;
grant execute on function private.automation_v3_immutable(),private.automation_v3_invalidate(),public.automation_v3_page(uuid,uuid,text,bigint,int,text),public.deactivate_automation_v3(uuid,uuid,bigint) to service_role;

create function private.automation_v3_financial_guard() returns trigger language plpgsql security invoker set search_path='' as $$begin
 if new.kind not in ('models','modelHistory') then return new;end if;
 if new.entity_id is distinct from new.data->>'productId' then raise exception 'Financial record identity mismatch';end if;
 perform 1 from public.automation_v3_control where tenant_id=new.tenant_id and active for update;
 if new.data#>>'{financial,revision}' is not null and exists(select 1 from public.automation_v3_records x
 where x.tenant_id=new.tenant_id and x.kind in ('models','modelHistory') and x.entity_id=new.entity_id
 and x.data#>>'{financial,revision}'=new.data#>>'{financial,revision}' and x.data->'financial' is distinct from new.data->'financial') then raise exception 'Conflicting financial history';end if;
 if tg_op='UPDATE' and old.kind='models' and old.data->'financial' is not null and old.data->'financial'<>'null'::jsonb and old.data->'financial' is distinct from new.data->'financial' then
 if not exists(select 1 from public.automation_v3_records x where x.tenant_id=old.tenant_id and x.kind='modelHistory' and x.entity_id=old.entity_id and x.data=old.data) then raise exception 'Preserve prior financial model before replacement';end if;
 if new.data#>>'{financial,revision}' is not null and (new.data#>>'{financial,revision}')::bigint<=(old.data#>>'{financial,revision}')::bigint then raise exception 'Financial revision must advance';end if;
 end if;
 return new;
end $$;
create trigger automation_v3_financial_guard before insert or update on public.automation_v3_records for each row execute function private.automation_v3_financial_guard();
revoke all on function private.automation_v3_financial_guard() from public,anon,authenticated;
grant execute on function private.automation_v3_financial_guard() to service_role;

commit;
