begin;
create schema sellerpiece_r325_20261026;
revoke all on schema sellerpiece_r325_20261026 from public,anon,authenticated;
grant usage on schema sellerpiece_r325_20261026 to authenticated,service_role;
create table sellerpiece_r325_20261026.users(id uuid primary key);
alter table sellerpiece_r325_20261026.users enable row level security;
revoke all on sellerpiece_r325_20261026.users from public,anon,authenticated;
commit;
begin;
create schema if not exists sellerpiece_r325_20261026_private;
revoke all on schema sellerpiece_r325_20261026_private from public, anon, authenticated;
grant usage on schema sellerpiece_r325_20261026_private to service_role;

create table sellerpiece_r325_20261026.tenants (
 id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 1 and 100), created_at timestamptz not null default now()
);
create table sellerpiece_r325_20261026.memberships (
 tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,
 user_id uuid not null references sellerpiece_r325_20261026.users(id) on delete cascade,
 role text not null check(role in ('owner','admin','viewer')),
 primary key(tenant_id,user_id)
);
create index memberships_by_user on sellerpiece_r325_20261026.memberships(user_id,tenant_id);
alter table sellerpiece_r325_20261026.tenants enable row level security;
alter table sellerpiece_r325_20261026.memberships enable row level security;
create policy own_memberships on sellerpiece_r325_20261026.memberships for select to authenticated using(user_id=(select auth.uid()));
create policy member_tenants on sellerpiece_r325_20261026.tenants for select to authenticated using(exists(select 1 from sellerpiece_r325_20261026.memberships m where m.tenant_id=id and m.user_id=(select auth.uid())));
grant select on sellerpiece_r325_20261026.tenants,sellerpiece_r325_20261026.memberships to authenticated;
grant all on sellerpiece_r325_20261026.tenants,sellerpiece_r325_20261026.memberships to service_role;

create table sellerpiece_r325_20261026.products (
 tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,
 id text not null, marketplace text not null, currency text not null check(currency in ('INR','USD')),
 data jsonb not null, updated_at timestamptz not null default now(), primary key(tenant_id,id)
);
create table sellerpiece_r325_20261026.orders (
 tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,
 id text not null, marketplace text not null, currency text not null check(currency in ('INR','USD')),
 order_date date not null, data jsonb not null, updated_at timestamptz not null default now(), primary key(tenant_id,marketplace,id)
);
create index orders_by_period on sellerpiece_r325_20261026.orders(tenant_id,order_date);
create table sellerpiece_r325_20261026.financial_events (
 tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,
 id text not null, marketplace text not null, currency text not null check(currency in ('INR','USD')),
 source text not null, component_key text not null,
 kind text not null check(kind in ('sale','discount','refund','fees','cogs','advertising','shipping','tax','expense','reimbursement')),
 amount bigint not null check(amount between -9007199254740991 and 9007199254740991), event_date date not null,
 status text not null check(status in ('estimated','actual')), data jsonb not null,
 primary key(tenant_id,marketplace,source,id), created_at timestamptz not null default now()
);
create index events_by_period on sellerpiece_r325_20261026.financial_events(tenant_id,currency,event_date);
create index events_by_component on sellerpiece_r325_20261026.financial_events(tenant_id,marketplace,component_key,status);
create table sellerpiece_r325_20261026.expenses (tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,id text not null,data jsonb not null,primary key(tenant_id,id));
create table sellerpiece_r325_20261026.campaigns (tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,id text not null,data jsonb not null,primary key(tenant_id,id));
create table sellerpiece_r325_20261026.purchase_orders (tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,id text not null,data jsonb not null,primary key(tenant_id,id));
create table sellerpiece_r325_20261026.preferences (tenant_id uuid primary key references sellerpiece_r325_20261026.tenants(id) on delete cascade,data jsonb not null default '{}');
create table sellerpiece_r325_20261026.dismissed_alerts (tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,id text not null,primary key(tenant_id,id));
create table sellerpiece_r325_20261026.cost_history (tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),product_id text not null,effective_date date not null,unit_cost bigint not null check(unit_cost>=0),currency text not null,unique(tenant_id,product_id,effective_date),foreign key(tenant_id,product_id) references sellerpiece_r325_20261026.products(tenant_id,id));
create table sellerpiece_r325_20261026.inventory_snapshots (tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,id text not null,observed_at timestamptz not null,data jsonb not null,primary key(tenant_id,id));
create table sellerpiece_r325_20261026.sync_jobs (tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),provider text not null,status text not null check(status in ('queued','running','succeeded','failed')),started_at timestamptz,finished_at timestamptz,checkpoint jsonb,error_code text,created_at timestamptz not null default now());
create index sync_jobs_by_tenant on sellerpiece_r325_20261026.sync_jobs(tenant_id,created_at desc);
create unique index one_running_job on sellerpiece_r325_20261026.sync_jobs(tenant_id,provider) where status in ('queued','running');
create table sellerpiece_r325_20261026.raw_imports (tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,provider text not null,id text not null,imported_at timestamptz not null default now(),data jsonb not null,primary key(tenant_id,provider,id));
create table sellerpiece_r325_20261026.reconciliations (tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),currency text not null,period_start date not null,period_end date not null,expected_amount bigint not null,observed_amount bigint not null,status text not null check(status in ('unmatched','matched','review')),created_at timestamptz not null default now());
create table sellerpiece_r325_20261026.audit_logs (tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),actor_id uuid references sellerpiece_r325_20261026.users(id),action text not null,entity text not null,created_at timestamptz not null default now());

do $$ declare table_name text; writable boolean; begin
 foreach table_name in array array['products','orders','financial_events','expenses','campaigns','purchase_orders','preferences','dismissed_alerts','cost_history','inventory_snapshots','sync_jobs','raw_imports','reconciliations','audit_logs'] loop
  execute format('alter table sellerpiece_r325_20261026.%I enable row level security',table_name);
  execute format('create policy tenant_read on sellerpiece_r325_20261026.%I for select to authenticated using(exists(select 1 from sellerpiece_r325_20261026.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',table_name,table_name);
  execute format('grant select on sellerpiece_r325_20261026.%I to authenticated',table_name);
  writable:=table_name=any(array['products','expenses','purchase_orders','preferences','dismissed_alerts']);
  if writable then
   execute format('create policy tenant_insert on sellerpiece_r325_20261026.%I for insert to authenticated with check(exists(select 1 from sellerpiece_r325_20261026.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin'')))',table_name,table_name);
   execute format('create policy tenant_update on sellerpiece_r325_20261026.%I for update to authenticated using(exists(select 1 from sellerpiece_r325_20261026.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin''))) with check(exists(select 1 from sellerpiece_r325_20261026.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin'')))',table_name,table_name,table_name);
   execute format('create policy tenant_delete on sellerpiece_r325_20261026.%I for delete to authenticated using(exists(select 1 from sellerpiece_r325_20261026.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin'')))',table_name,table_name);
   execute format('grant insert,update,delete on sellerpiece_r325_20261026.%I to authenticated',table_name);
  end if;
  execute format('grant all on sellerpiece_r325_20261026.%I to service_role',table_name);
 end loop;
end $$;

create table sellerpiece_r325_20261026_private.credentials (tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,provider text not null check(provider in ('sp','ads')),encrypted_token text not null,seller_id text,region text not null,marketplace text not null,updated_at timestamptz not null default now(),primary key(tenant_id,provider));
create table sellerpiece_r325_20261026_private.oauth_states (state_hash text primary key,tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,user_id uuid not null references sellerpiece_r325_20261026.users(id),provider text not null,expires_at timestamptz not null,region text not null,marketplace text not null);
alter table sellerpiece_r325_20261026_private.credentials enable row level security;
alter table sellerpiece_r325_20261026_private.oauth_states enable row level security;
grant all on sellerpiece_r325_20261026_private.credentials,sellerpiece_r325_20261026_private.oauth_states to service_role;

-- RPC functions are invoker-scoped and executable only by the server service role.
create function sellerpiece_r325_20261026.store_oauth_state(p_hash text,p_tenant uuid,p_user uuid,p_provider text,p_region text,p_marketplace text) returns void language sql security invoker set search_path='' as $$insert into sellerpiece_r325_20261026_private.oauth_states values(p_hash,p_tenant,p_user,p_provider,now()+interval '10 minutes',p_region,p_marketplace)$$;
create function sellerpiece_r325_20261026.consume_oauth_state(p_hash text) returns setof sellerpiece_r325_20261026_private.oauth_states language sql security invoker set search_path='' as $$delete from sellerpiece_r325_20261026_private.oauth_states where state_hash=p_hash and expires_at>now() returning *$$;
create function sellerpiece_r325_20261026.store_credential(p_tenant uuid,p_provider text,p_token text,p_seller text,p_region text,p_marketplace text) returns void language sql security invoker set search_path='' as $$insert into sellerpiece_r325_20261026_private.credentials values(p_tenant,p_provider,p_token,p_seller,p_region,p_marketplace,now()) on conflict(tenant_id,provider) do update set encrypted_token=excluded.encrypted_token,seller_id=excluded.seller_id,region=excluded.region,marketplace=excluded.marketplace,updated_at=now()$$;
create function sellerpiece_r325_20261026.read_credential(p_tenant uuid,p_provider text) returns setof sellerpiece_r325_20261026_private.credentials language sql security invoker set search_path='' as $$select * from sellerpiece_r325_20261026_private.credentials where tenant_id=p_tenant and provider=p_provider$$;
revoke execute on function sellerpiece_r325_20261026.store_oauth_state(text,uuid,uuid,text,text,text),sellerpiece_r325_20261026.consume_oauth_state(text),sellerpiece_r325_20261026.store_credential(uuid,text,text,text,text,text),sellerpiece_r325_20261026.read_credential(uuid,text) from public,anon,authenticated;
grant execute on function sellerpiece_r325_20261026.store_oauth_state(text,uuid,uuid,text,text,text),sellerpiece_r325_20261026.consume_oauth_state(text),sellerpiece_r325_20261026.store_credential(uuid,text,text,text,text,text),sellerpiece_r325_20261026.read_credential(uuid,text) to service_role;

-- Inventory receipt is an atomic row-locked transaction, subject to caller RLS.
create function sellerpiece_r325_20261026.transition_purchase_order(p_tenant uuid,p_id text,p_status text) returns void language plpgsql security invoker set search_path='' as $$
declare po jsonb; product jsonb; current_status text; quantity int;
begin
 if p_status not in ('Ordered','Received') then raise exception 'Invalid status'; end if;
 select data into po from sellerpiece_r325_20261026.purchase_orders where tenant_id=p_tenant and id=p_id for update;
 if po is null then raise exception 'Purchase order unavailable'; end if;
 current_status:=po->>'status';quantity:=(po->>'quantity')::int;
 if current_status=p_status then return; end if;
 if current_status='Received' then raise exception 'Receipt is final'; end if;
 select data into product from sellerpiece_r325_20261026.products where tenant_id=p_tenant and id=po->>'productId' for update;
 if product is null then raise exception 'Product unavailable'; end if;
 if p_status='Ordered' then product:=jsonb_set(product,'{inbound}',to_jsonb(coalesce((product->>'inbound')::int,0)+quantity));
 else
  product:=jsonb_set(product,'{stock}',to_jsonb(coalesce((product->>'stock')::int,0)+quantity));
  if current_status='Ordered' then product:=jsonb_set(product,'{inbound}',to_jsonb(greatest(0,coalesce((product->>'inbound')::int,0)-quantity)));end if;
 end if;
 update sellerpiece_r325_20261026.products set data=product,updated_at=now() where tenant_id=p_tenant and id=po->>'productId';
 update sellerpiece_r325_20261026.purchase_orders set data=jsonb_set(po,'{status}',to_jsonb(p_status)) where tenant_id=p_tenant and id=p_id;
end $$;
revoke execute on function sellerpiece_r325_20261026.transition_purchase_order(uuid,text,text) from public,anon;
grant execute on function sellerpiece_r325_20261026.transition_purchase_order(uuid,text,text) to authenticated,service_role;
create function sellerpiece_r325_20261026.store_product_configuration(p_tenant uuid,p_id text,p_patch jsonb,p_effective date,p_actor uuid) returns void language plpgsql security invoker set search_path='' as $$
declare product_currency text;
begin
 update sellerpiece_r325_20261026.products set data=data||p_patch,updated_at=now() where tenant_id=p_tenant and id=p_id returning currency into product_currency;
 if not found then raise exception 'Product unavailable';end if;
 if p_patch ? 'cost' then
  insert into sellerpiece_r325_20261026.cost_history(tenant_id,product_id,effective_date,unit_cost,currency) values(p_tenant,p_id,p_effective,(p_patch->>'cost')::bigint,product_currency)
  on conflict(tenant_id,product_id,effective_date) do update set unit_cost=excluded.unit_cost;
 end if;
 insert into sellerpiece_r325_20261026.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'product_updated',p_id);
end $$;
revoke execute on function sellerpiece_r325_20261026.store_product_configuration(uuid,text,jsonb,date,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r325_20261026.store_product_configuration(uuid,text,jsonb,date,uuid) to service_role;
commit;

begin;
create table sellerpiece_r325_20261026.automation_state(tenant_id uuid primary key references sellerpiece_r325_20261026.tenants(id) on delete cascade,revision bigint not null default 0,data jsonb not null,updated_at timestamptz not null default now());
alter table sellerpiece_r325_20261026.automation_state enable row level security;
create policy tenant_read on sellerpiece_r325_20261026.automation_state for select to authenticated using(exists(select 1 from sellerpiece_r325_20261026.memberships m where m.tenant_id=automation_state.tenant_id and m.user_id=(select auth.uid())));
grant select on sellerpiece_r325_20261026.automation_state to authenticated; grant all on sellerpiece_r325_20261026.automation_state to service_role;
do $$ declare t text; begin
 foreach t in array array['repricing_rules','repricing_assignments','competitor_observations','repricing_events','price_history','advertising_accounts','managed_campaigns','ad_groups','ad_keywords','ad_targets','search_term_performance','ppc_automation_rules','automation_execution_logs','seller_approvals'] loop
  execute format('create table sellerpiece_r325_20261026.%I(tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,id text not null,data jsonb not null,created_at timestamptz not null default now(),primary key(tenant_id,id))',t);
  execute format('alter table sellerpiece_r325_20261026.%I enable row level security',t);
  execute format('create policy tenant_read on sellerpiece_r325_20261026.%I for select to authenticated using(exists(select 1 from sellerpiece_r325_20261026.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',t,t);
  execute format('grant select on sellerpiece_r325_20261026.%I to authenticated',t); execute format('grant all on sellerpiece_r325_20261026.%I to service_role',t);
 end loop;
end $$;
create index repricing_events_by_time on sellerpiece_r325_20261026.repricing_events(tenant_id,created_at desc);
create index automation_logs_by_time on sellerpiece_r325_20261026.automation_execution_logs(tenant_id,created_at desc);
create function sellerpiece_r325_20261026.save_automation_state(p_tenant uuid,p_expected bigint,p_state jsonb,p_actor uuid) returns void language plpgsql security invoker set search_path='' as $$
declare actual bigint; t text; key_name text; record jsonb; record_id text; append_only boolean;
begin
 if not exists(select 1 from sellerpiece_r325_20261026.memberships where tenant_id=p_tenant and user_id=p_actor and role in ('owner','admin')) then raise exception 'Writer access required'; end if;
 insert into sellerpiece_r325_20261026.automation_state(tenant_id,revision,data) values(p_tenant,0,'{}') on conflict do nothing;
 select revision into actual from sellerpiece_r325_20261026.automation_state where tenant_id=p_tenant for update;
 if actual<>p_expected or (p_state->>'revision')::bigint<>p_expected+1 then raise exception 'Automation changed; retry from current state'; end if;
 update sellerpiece_r325_20261026.automation_state set revision=p_expected+1,data=p_state,updated_at=now() where tenant_id=p_tenant;
 for t,key_name in select * from (values ('repricing_rules','rules'),('repricing_assignments','assignments'),('competitor_observations','observations'),('managed_campaigns','campaigns'),('ad_groups','adGroups'),('ad_targets','targets'),('search_term_performance','searchTerms'),('ppc_automation_rules','ppcRules'),('automation_execution_logs','executions'),('seller_approvals','approvals')) as mapping(t,k) loop
  append_only:=t in ('competitor_observations','automation_execution_logs','seller_approvals');
  for record in select value from jsonb_array_elements(coalesce(p_state->key_name,'[]')) loop
   record_id:=case when t='repricing_assignments' then record->>'productId' else record->>'id' end;
   if append_only then execute format('insert into sellerpiece_r325_20261026.%I(tenant_id,id,data) values($1,$2,$3) on conflict do nothing',t) using p_tenant,record_id,record;
   else execute format('insert into sellerpiece_r325_20261026.%I(tenant_id,id,data) values($1,$2,$3) on conflict(tenant_id,id) do update set data=excluded.data',t) using p_tenant,record_id,record; end if;
   if t='ad_targets' and record->>'kind' in ('Keyword','Negative keyword') then insert into sellerpiece_r325_20261026.ad_keywords(tenant_id,id,data) values(p_tenant,record_id,record) on conflict(tenant_id,id) do update set data=excluded.data; end if;
   if t='automation_execution_logs' and record->>'module'='repricer' then
    insert into sellerpiece_r325_20261026.repricing_events(tenant_id,id,data) values(p_tenant,record_id,record) on conflict do nothing;
    if record->>'action'='price' and record->>'status'='Applied (simulation)' then insert into sellerpiece_r325_20261026.price_history(tenant_id,id,data) values(p_tenant,record_id,record) on conflict do nothing; end if;
   end if;
  end loop;
 end loop;
 insert into sellerpiece_r325_20261026.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_state_saved',(p_expected+1)::text);
end $$;
revoke execute on function sellerpiece_r325_20261026.save_automation_state(uuid,bigint,jsonb,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r325_20261026.save_automation_state(uuid,bigint,jsonb,uuid) to service_role;
commit;

begin;
-- Preserve historical events while keeping the editable profile projection in
-- sync with the canonical, writer-authorized automation state transaction.
create function sellerpiece_r325_20261026.prune_removed_repricing_profiles() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  delete from sellerpiece_r325_20261026.repricing_rules r where r.tenant_id=new.tenant_id
    and not exists(select 1 from jsonb_array_elements(coalesce(new.data->'rules','[]'::jsonb)) x where x->>'id'=r.id);
  return new;
end $$;
create trigger prune_removed_repricing_profiles after update of data on sellerpiece_r325_20261026.automation_state
for each row execute function sellerpiece_r325_20261026.prune_removed_repricing_profiles();
revoke execute on function sellerpiece_r325_20261026.prune_removed_repricing_profiles() from public,anon,authenticated;
grant execute on function sellerpiece_r325_20261026.prune_removed_repricing_profiles() to service_role;
commit;
begin;

-- Retain the existing canonical JSON, writer authorization, CAS and immutable
-- event semantics. Batch each projection and avoid rewriting unchanged rows.
create or replace function sellerpiece_r325_20261026.save_automation_state(p_tenant uuid,p_expected bigint,p_state jsonb,p_actor uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare actual bigint; t text; key_name text; id_key text; append_only boolean;
begin
 if not exists(select 1 from sellerpiece_r325_20261026.memberships where tenant_id=p_tenant and user_id=p_actor and role in ('owner','admin')) then
  raise exception 'Writer access required';
 end if;
 if jsonb_typeof(p_state) is distinct from 'object' then raise exception 'Automation state must be an object'; end if;
 insert into sellerpiece_r325_20261026.automation_state(tenant_id,revision,data) values(p_tenant,0,'{}') on conflict do nothing;
 select revision into actual from sellerpiece_r325_20261026.automation_state where tenant_id=p_tenant for update;
 if actual is distinct from p_expected or (p_state->>'revision')::bigint is distinct from p_expected+1 then
  raise exception 'Automation changed; retry from current state';
 end if;
 update sellerpiece_r325_20261026.automation_state set revision=p_expected+1,data=p_state,updated_at=now() where tenant_id=p_tenant;

 for t,key_name in select * from (values
  ('repricing_rules','rules'),('repricing_assignments','assignments'),('competitor_observations','observations'),
  ('managed_campaigns','campaigns'),('ad_groups','adGroups'),('ad_targets','targets'),
  ('search_term_performance','searchTerms'),('ppc_automation_rules','ppcRules'),
  ('automation_execution_logs','executions'),('seller_approvals','approvals')) as mapping(t,k)
 loop
  id_key:=case when t='repricing_assignments' then 'productId' else 'id' end;
  append_only:=t in ('competitor_observations','automation_execution_logs','seller_approvals');
  -- Legacy duplicate IDs use first historical / last editable value, as before.
  if append_only then
   execute format('insert into sellerpiece_r325_20261026.%I(tenant_id,id,data)
    select $1, record_id, value from (
      select distinct on (value->>$3) value->>$3 record_id,value
      from jsonb_array_elements(coalesce($2,''[]''::jsonb)) with ordinality x(value,ordinal)
      order by value->>$3,ordinal asc
    ) records on conflict do nothing',t) using p_tenant,p_state->key_name,id_key;
  else
   execute format('insert into sellerpiece_r325_20261026.%I as target(tenant_id,id,data)
    select $1, record_id, value from (
      select distinct on (value->>$3) value->>$3 record_id,value
      from jsonb_array_elements(coalesce($2,''[]''::jsonb)) with ordinality x(value,ordinal)
      order by value->>$3,ordinal desc
    ) records on conflict(tenant_id,id) do update set data=excluded.data
    where target.data is distinct from excluded.data',t) using p_tenant,p_state->key_name,id_key;
  end if;
 end loop;
 insert into sellerpiece_r325_20261026.ad_keywords as target(tenant_id,id,data)
 select p_tenant,value->>'id',value from (
  select distinct on (value->>'id') value from jsonb_array_elements(coalesce(p_state->'targets','[]'::jsonb)) with ordinality x(value,ordinal)
  where value->>'kind' in ('Keyword','Negative keyword') order by value->>'id',ordinal desc
 ) records on conflict(tenant_id,id) do update set data=excluded.data where target.data is distinct from excluded.data;
 insert into sellerpiece_r325_20261026.repricing_events(tenant_id,id,data)
 select p_tenant,value->>'id',value from jsonb_array_elements(coalesce(p_state->'executions','[]'::jsonb)) x(value)
 where value->>'module'='repricer' on conflict do nothing;
 insert into sellerpiece_r325_20261026.price_history(tenant_id,id,data)
 select p_tenant,value->>'id',value from jsonb_array_elements(coalesce(p_state->'executions','[]'::jsonb)) x(value)
 where value->>'module'='repricer' and value->>'action'='price' and value->>'status'='Applied (simulation)' on conflict do nothing;
 insert into sellerpiece_r325_20261026.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_state_saved',(p_expected+1)::text);
end $$;
revoke execute on function sellerpiece_r325_20261026.save_automation_state(uuid,bigint,jsonb,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r325_20261026.save_automation_state(uuid,bigint,jsonb,uuid) to service_role;

commit;

begin;
insert into sellerpiece_r325_20261026.users values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into sellerpiece_r325_20261026.tenants(id,name) values('11111111-1111-4111-8111-111111111111','R325 synthetic A'),('22222222-2222-4222-8222-222222222222','R325 synthetic B');
insert into sellerpiece_r325_20261026.memberships values('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','owner'),('22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','owner');commit;
begin;
create table sellerpiece_r325_20261026.account_profiles(user_id uuid primary key references sellerpiece_r325_20261026.users(id),approval text not null);
alter table sellerpiece_r325_20261026.account_profiles enable row level security;
revoke all on sellerpiece_r325_20261026.account_profiles from public,anon,authenticated;grant select on sellerpiece_r325_20261026.account_profiles to service_role;
insert into sellerpiece_r325_20261026.account_profiles select id,'approved' from sellerpiece_r325_20261026.users;
-- SQL claim fixture only, intentionally NOT managed-session qualification.
create function sellerpiece_r325_20261026_private.active_seller_session() returns boolean language sql stable security invoker set search_path='' as $$select auth.uid() is not null$$;
revoke all on function sellerpiece_r325_20261026_private.active_seller_session() from public,anon,authenticated;grant execute on function sellerpiece_r325_20261026_private.active_seller_session() to service_role;
commit;
begin;
-- Additive, dormant until explicit per-tenant activation. Never auto-enroll users.
create table sellerpiece_r325_20261026.automation_v3_control(
 tenant_id uuid primary key references sellerpiece_r325_20261026.tenants(id) on delete cascade,
 active boolean not null default true, config_version bigint not null default 1,
 generation bigint not null, config jsonb not null, collections text[] not null,
 activated_at timestamptz not null default now()
);
create table sellerpiece_r325_20261026.automation_v3_archive(
 tenant_id uuid primary key references sellerpiece_r325_20261026.tenants(id) on delete cascade,
 source_revision bigint not null, source_hash text not null, data jsonb not null,
 created_at timestamptz not null default now()
);
create table sellerpiece_r325_20261026.automation_v3_records(
 tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,
 kind text not null check(kind in ('rules','assignments','models','modelHistory','observations','campaigns','adGroups','targets','searchTerms','ppcRules','proposals','executions','approvals')),
 id text not null check(length(id) between 1 and 200), entity_id text,
 version bigint not null default 1 check(version>0), data jsonb not null check(jsonb_typeof(data)='object'),
 sequence bigint generated always as identity, primary key(tenant_id,kind,id)
);
create index automation_v3_entity on sellerpiece_r325_20261026.automation_v3_records(tenant_id,kind,entity_id,sequence desc);
create index automation_v3_page on sellerpiece_r325_20261026.automation_v3_records(tenant_id,kind,sequence desc);
create table sellerpiece_r325_20261026.automation_v3_listings(
 tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade, product_id text not null, version bigint not null,
 primary key(tenant_id,product_id)
);
create table sellerpiece_r325_20261026.automation_v3_receipts(
 tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,
 id uuid not null, intent_hash text not null, response jsonb not null,
 created_at timestamptz not null default now(), primary key(tenant_id,id)
);
create function sellerpiece_r325_20261026_private.automation_v3_authorize(p_tenant uuid,p_actor uuid,p_write boolean) returns void
language plpgsql security invoker set search_path='' as $$begin
 if not exists(select 1 from sellerpiece_r325_20261026.memberships m join sellerpiece_r325_20261026.account_profiles a on a.user_id=m.user_id
 where m.tenant_id=p_tenant and m.user_id=p_actor and a.approval='approved' and (not p_write or m.role in ('owner','admin'))) then raise exception 'Workspace access denied';end if;
end $$;
create function sellerpiece_r325_20261026_private.automation_v3_key(p_kind text,p_data jsonb,p_ordinal bigint) returns text
language sql immutable security invoker set search_path='' as $$select case
 when p_kind in ('models','assignments') then p_data->>'productId'
 when p_kind='modelHistory' then 'legacy-'||p_ordinal::text else p_data->>'id' end$$;
create function sellerpiece_r325_20261026.automation_v3_export(p_tenant uuid,p_actor uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r325_20261026.automation_v3_control; s jsonb; k text;
begin
 perform sellerpiece_r325_20261026_private.automation_v3_authorize(p_tenant,p_actor,false);
 select * into strict h from sellerpiece_r325_20261026.automation_v3_control where tenant_id=p_tenant and active;
 s:=h.config||jsonb_build_object('revision',h.generation);
 foreach k in array h.collections loop
 s:=s||jsonb_build_object(k,(select coalesce(jsonb_agg(data order by sequence),'[]'::jsonb) from sellerpiece_r325_20261026.automation_v3_records where tenant_id=p_tenant and kind=k));
 end loop;return s;
end $$;
create function sellerpiece_r325_20261026.activate_automation_v3(p_tenant uuid,p_actor uuid,p_expected bigint,p_backup_hash text) returns void
language plpgsql security invoker set search_path='' as $$
declare s jsonb; actual bigint; hash text; k text; projection_table text; conflict boolean; r jsonb; n bigint; key text; fields text[]:=array['rules','assignments','models','modelHistory','observations','campaigns','adGroups','targets','searchTerms','ppcRules','proposals','executions','approvals']; present text[]:='{}';
begin
 perform sellerpiece_r325_20261026_private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant::text,0));
 select data,revision into strict s,actual from sellerpiece_r325_20261026.automation_state where tenant_id=p_tenant for update;
 hash:=encode(sha256(convert_to(s::text,'UTF8')),'hex');
 if actual is distinct from p_expected or p_backup_hash is distinct from hash then raise exception 'Verified backup hash or source revision changed';end if;
 if exists(select 1 from sellerpiece_r325_20261026.automation_v3_control where tenant_id=p_tenant) then raise exception 'Already initialized';end if;
 if octet_length(s::text)>67108864 or jsonb_typeof(s) is distinct from 'object' then raise exception 'Unsupported activation size or shape';end if;
 foreach k in array fields loop
 if s ? k then
 if jsonb_typeof(s->k) is distinct from 'array' then raise exception 'Invalid legacy collection %',k;end if;
 present:=array_append(present,k);
 for r,n in select value,ordinality from jsonb_array_elements(s->k) with ordinality loop
 key:=sellerpiece_r325_20261026_private.automation_v3_key(k,r,n);
 if k in ('observations','executions','approvals') then
 projection_table:=case k when 'observations' then 'competitor_observations' when 'executions' then 'automation_execution_logs' else 'seller_approvals' end;
 execute format('select exists(select 1 from sellerpiece_r325_20261026.%I where tenant_id=$1 and id=$2 and data is distinct from $3)',projection_table) into conflict using p_tenant,key,r;
 if conflict then raise exception 'Conflicting immutable legacy projection in %',k;end if;
 end if;
 if jsonb_typeof(r) is distinct from 'object' or key is null or length(key) not between 1 and 200 or octet_length(r::text)>262144 then raise exception 'Invalid legacy record in %',k;end if;
 if k in ('proposals','executions') and r ? 'productId' and r ? 'entityId' and r->>'productId' is distinct from r->>'entityId' then raise exception 'Conflicting record identity';end if;
 insert into sellerpiece_r325_20261026.automation_v3_records(tenant_id,kind,id,entity_id,data) values(p_tenant,k,key,case when k in ('proposals','executions') then r->>'entityId' else r->>'productId' end,r);
 end loop;
 end if;end loop;
 if (select count(*) from sellerpiece_r325_20261026.automation_v3_records where tenant_id=p_tenant)>100000 then raise exception 'Activation record limit exceeded';end if;
 insert into sellerpiece_r325_20261026.automation_v3_archive(tenant_id,source_revision,source_hash,data) values(p_tenant,actual,hash,s);
 insert into sellerpiece_r325_20261026.automation_v3_control(tenant_id,generation,config,collections) values(p_tenant,actual,s-fields-'revision',present);
 insert into sellerpiece_r325_20261026.automation_v3_listings(tenant_id,product_id,version) select p_tenant,id,actual from sellerpiece_r325_20261026.products where tenant_id=p_tenant;
 if sellerpiece_r325_20261026.automation_v3_export(p_tenant,p_actor) is distinct from s then raise exception 'Activation round-trip mismatch';end if;
 insert into sellerpiece_r325_20261026.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_v3_activated',hash);
end $$;
create function sellerpiece_r325_20261026_private.automation_v3_legacy_fence() returns trigger language plpgsql security invoker set search_path='' as $$
declare old_tenant uuid; new_tenant uuid;begin
 if tg_op<>'INSERT' then old_tenant:=old.tenant_id;end if;
 if tg_op<>'DELETE' then new_tenant:=new.tenant_id;end if;
 if tg_op='DELETE' and pg_trigger_depth()>1 then return old;end if;
 if exists(select 1 from sellerpiece_r325_20261026.automation_v3_control where tenant_id in(old_tenant,new_tenant) and active) then raise exception 'Automation uses normalized persistence';end if;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
create trigger automation_v3_legacy_fence before insert or update or delete on sellerpiece_r325_20261026.automation_state for each row execute function sellerpiece_r325_20261026_private.automation_v3_legacy_fence();
-- RLS complements existing membership/session policies; clients have no write grant.
do $$declare t text;begin foreach t in array array['automation_v3_control','automation_v3_archive','automation_v3_records','automation_v3_listings','automation_v3_receipts'] loop
 execute format('alter table sellerpiece_r325_20261026.%I enable row level security',t);
 execute format('revoke all on sellerpiece_r325_20261026.%I from public,anon,authenticated,service_role',t);
 execute format('grant select,insert,update,delete on sellerpiece_r325_20261026.%I to service_role',t);
 if t not in ('automation_v3_archive','automation_v3_receipts') then
 execute format('grant select on sellerpiece_r325_20261026.%I to authenticated',t);
 execute format('create policy tenant_read on sellerpiece_r325_20261026.%I for select to authenticated using(exists(select 1 from sellerpiece_r325_20261026.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',t,t);
 end if;
 end loop;end $$;
revoke all on sequence sellerpiece_r325_20261026.automation_v3_records_sequence_seq from public,anon,authenticated,service_role;
grant usage,select on sequence sellerpiece_r325_20261026.automation_v3_records_sequence_seq to service_role;
revoke all on function sellerpiece_r325_20261026_private.automation_v3_authorize(uuid,uuid,boolean),sellerpiece_r325_20261026_private.automation_v3_key(text,jsonb,bigint),sellerpiece_r325_20261026_private.automation_v3_legacy_fence(),sellerpiece_r325_20261026.activate_automation_v3(uuid,uuid,bigint,text),sellerpiece_r325_20261026.automation_v3_export(uuid,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r325_20261026_private.automation_v3_authorize(uuid,uuid,boolean),sellerpiece_r325_20261026_private.automation_v3_key(text,jsonb,bigint),sellerpiece_r325_20261026_private.automation_v3_legacy_fence(),sellerpiece_r325_20261026.activate_automation_v3(uuid,uuid,bigint,text),sellerpiece_r325_20261026.automation_v3_export(uuid,uuid) to service_role;
create function sellerpiece_r325_20261026.automation_v3_commit(p_tenant uuid,p_actor uuid,p_event uuid,p_intent jsonb,p_config_version bigint,p_versions jsonb,p_changes jsonb,p_config jsonb default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r325_20261026.automation_v3_control; receipt sellerpiece_r325_20261026.automation_v3_receipts; intent_hash text; r jsonb; current_row sellerpiece_r325_20261026.automation_v3_records;
 key text; entity text; parent_module text; v_kind text; expected bigint; actual bigint; changed int:=0; global_change boolean:=false;
 before_changes int; touched text[]:='{}'; output jsonb:='[]'; versions jsonb; response jsonb;
begin
 perform sellerpiece_r325_20261026_private.automation_v3_authorize(p_tenant,p_actor,true);
 if p_event is null or p_intent is null or octet_length(p_intent::text)>262144 or jsonb_typeof(p_versions) is distinct from 'array' or jsonb_typeof(p_changes) is distinct from 'array'
 or octet_length(jsonb_build_object('intent',p_intent,'versions',p_versions,'changes',p_changes,'config',p_config)::text)>2097152 or octet_length(p_versions::text)>65536 or jsonb_array_length(p_versions)>100 or jsonb_array_length(p_changes)>1000 or octet_length(p_changes::text)>2097152 then raise exception 'Invalid bounded mutation';end if;
 intent_hash:=encode(sha256(convert_to(jsonb_build_object('actor',p_actor,'intent',p_intent)::text,'UTF8')),'hex');
 select * into strict h from sellerpiece_r325_20261026.automation_v3_control where tenant_id=p_tenant and active for update;
 select * into receipt from sellerpiece_r325_20261026.automation_v3_receipts where tenant_id=p_tenant and id=p_event;
 if found then
 if receipt.intent_hash is distinct from intent_hash then raise exception 'Idempotency intent changed';end if;
 return receipt.response;
 end if;
 if h.config_version is distinct from p_config_version then raise exception 'Configuration changed; reload';end if;
 if exists(select 1 from jsonb_array_elements(p_versions) x group by x->>'productId' having count(*)>1) or exists(select 1 from jsonb_array_elements(p_changes) x group by x->>'kind',x->>'id' having count(*)>1) then raise exception 'Duplicate mutation key';end if;
 for r in select value from jsonb_array_elements(p_versions) order by value->>'productId' loop
 if r->>'productId' is null or length(r->>'productId') not between 1 and 200 then raise exception 'Invalid bounded listing key';end if;
 select version into actual from sellerpiece_r325_20261026.automation_v3_listings where tenant_id=p_tenant and product_id=r->>'productId' for update;
 if not found or actual is distinct from (r->>'version')::bigint or not exists(select 1 from sellerpiece_r325_20261026.products where tenant_id=p_tenant and id=r->>'productId') then raise exception 'Listing changed or unavailable';end if;
 end loop;
 if p_config is not null then
 if jsonb_typeof(p_config) is distinct from 'object' or octet_length(p_config::text)>262144 or p_config ?| array['revision','rules','assignments','models','observations','executions','proposals','approvals','modelHistory','campaigns','adGroups','targets','searchTerms','ppcRules'] then raise exception 'Invalid configuration';end if;
 global_change:=p_config is distinct from h.config;
 end if;
 for r in select value from jsonb_array_elements(p_changes) order by case when value->>'kind'='modelHistory' then 0 else 1 end,value->>'kind',value->>'id' loop
 v_kind:=r->>'kind';key:=r->>'id';expected:=(r->>'expectedVersion')::bigint;before_changes:=changed;
 if v_kind is null or v_kind not in ('rules','assignments','models','modelHistory','observations','campaigns','adGroups','targets','searchTerms','ppcRules','proposals','executions','approvals') then raise exception 'Invalid record kind';end if;
 if key is null or length(key) not between 1 and 200 or expected is null or expected<0 then raise exception 'Invalid record version or key';end if;
 select * into current_row from sellerpiece_r325_20261026.automation_v3_records where tenant_id=p_tenant and automation_v3_records.kind=v_kind and id=key for update;
 actual:=case when found then current_row.version else 0 end;
 if r->'data' is null or r->'data'='null'::jsonb then
 if v_kind in ('models','modelHistory','observations','executions','approvals','proposals') then raise exception 'Immutable history';end if;
 if actual is distinct from expected then raise exception 'Record changed';end if;
 if actual>0 then
 entity:=current_row.entity_id;
 if v_kind in ('assignments','models') and not exists(select 1 from jsonb_array_elements(p_versions) v where v->>'productId'=entity) then raise exception 'Listing version required';end if;
 delete from sellerpiece_r325_20261026.automation_v3_records where tenant_id=p_tenant and automation_v3_records.kind=v_kind and id=key;
 changed:=changed+1;output:=output||jsonb_build_array(jsonb_build_object('kind',v_kind,'id',key,'deleted',true));
 if v_kind in ('assignments','models') then touched:=array_append(touched,entity);end if;
 end if;
 else
 if jsonb_typeof(r->'data') is distinct from 'object' or octet_length((r->'data')::text)>262144 then raise exception 'Invalid record data';end if;
 if v_kind in ('proposals','executions') and r->'data' ? 'productId' and r->'data' ? 'entityId' and r->'data'->>'productId' is distinct from r->'data'->>'entityId' then raise exception 'Conflicting record identity';end if;
 entity:=case when v_kind in ('proposals','executions') then r->'data'->>'entityId' else r->'data'->>'productId' end;
 if v_kind='approvals' and actual=0 then
 select x.entity_id,x.data->>'module' into entity,parent_module from sellerpiece_r325_20261026.automation_v3_records x where x.tenant_id=p_tenant and x.kind='proposals' and x.id=r->'data'->>'proposalId';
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
 insert into sellerpiece_r325_20261026.automation_v3_records as target(tenant_id,kind,id,entity_id,version,data) values(p_tenant,v_kind,key,entity,actual+1,r->'data')
 on conflict(tenant_id,kind,id) do update set version=excluded.version,data=excluded.data,entity_id=excluded.entity_id;
 changed:=changed+1;output:=output||jsonb_build_array(jsonb_build_object('kind',v_kind,'id',key,'data',r->'data','version',actual+1));
 if v_kind in ('assignments','models','observations') then touched:=array_append(touched,entity);end if;
 end if;
 end if;
 if changed>before_changes and v_kind in ('rules','campaigns','adGroups','targets','searchTerms','ppcRules') then global_change:=true;end if;
 end loop;
 -- Only actual input changes invalidate a SKU; proposal/status history is not input.
 update sellerpiece_r325_20261026.automation_v3_listings set version=version+1 where tenant_id=p_tenant and product_id=any(touched);
 update sellerpiece_r325_20261026.automation_v3_control set config=coalesce(p_config,config),config_version=config_version+case when global_change then 1 else 0 end,
 generation=generation+case when changed>0 or global_change then 1 else 0 end,
 collections=(select array_agg(distinct k) from unnest(collections||(select coalesce(array_agg(distinct value->>'kind'),'{}') from jsonb_array_elements(p_changes))) k)
 where tenant_id=p_tenant returning * into h;
 select coalesce(jsonb_object_agg(product_id,version),'{}') into versions from sellerpiece_r325_20261026.automation_v3_listings where tenant_id=p_tenant and product_id in(select value->>'productId' from jsonb_array_elements(p_versions));
 response:=jsonb_build_object('version',3,'generation',h.generation,'configVersion',h.config_version,'listingVersions',versions,'changes',output,'changedRows',changed,'config',case when global_change then h.config else null end);
 insert into sellerpiece_r325_20261026.automation_v3_receipts(tenant_id,id,intent_hash,response) values(p_tenant,p_event,intent_hash,response);
 insert into sellerpiece_r325_20261026.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_v3_mutation',p_event::text);
 return response;
end $$;
revoke all on function sellerpiece_r325_20261026.automation_v3_commit(uuid,uuid,uuid,jsonb,bigint,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function sellerpiece_r325_20261026.automation_v3_commit(uuid,uuid,uuid,jsonb,bigint,jsonb,jsonb,jsonb) to service_role;

create function sellerpiece_r325_20261026_private.automation_v3_immutable() returns trigger language plpgsql security invoker set search_path='' as $$begin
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
create trigger automation_v3_archive_immutable before update or delete on sellerpiece_r325_20261026.automation_v3_archive for each row execute function sellerpiece_r325_20261026_private.automation_v3_immutable();
create trigger automation_v3_history_immutable before update or delete on sellerpiece_r325_20261026.automation_v3_records for each row execute function sellerpiece_r325_20261026_private.automation_v3_immutable();
create trigger automation_v3_receipt_immutable before update or delete on sellerpiece_r325_20261026.automation_v3_receipts for each row execute function sellerpiece_r325_20261026_private.automation_v3_immutable();
revoke update,delete on sellerpiece_r325_20261026.automation_v3_receipts from service_role;
-- Private trigger privilege is limited to counters derived from already-authorized rows.
-- It cannot be called as an ordinary function and checks authenticated writers again.
create function sellerpiece_r325_20261026_private.automation_v3_invalidate() returns trigger language plpgsql security definer set search_path='' as $$
declare previous jsonb; current_value jsonb; r jsonb; tenant uuid; product text;
begin
 if tg_op<>'INSERT' then previous:=to_jsonb(old);end if;
 if tg_op<>'DELETE' then current_value:=to_jsonb(new);end if;
 for r in select distinct jsonb_build_object('tenant_id',value->>'tenant_id','product',case tg_table_name when 'products' then value->>'id' when 'cost_history' then value->>'product_id' when 'orders' then value->'data'->>'productId' else null end)
 from jsonb_array_elements(jsonb_build_array(previous,current_value)) where value is distinct from 'null'::jsonb loop
 tenant:=(r->>'tenant_id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||tenant::text,0));
 if current_setting('role',true) in ('anon','authenticated') and not exists(select 1 from sellerpiece_r325_20261026.memberships m join sellerpiece_r325_20261026.account_profiles a on a.user_id=m.user_id where m.tenant_id=tenant and m.user_id=(select auth.uid()) and m.role in ('owner','admin') and a.approval='approved' and (select sellerpiece_r325_20261026_private.active_seller_session())) then raise exception 'Workspace access denied';end if;
 perform 1 from sellerpiece_r325_20261026.automation_v3_control where tenant_id=tenant and active for update;
 if not found then continue;end if;
 if tg_table_name in ('preferences','credentials') then
 update sellerpiece_r325_20261026.automation_v3_control set config_version=config_version+1,generation=generation+1 where tenant_id=tenant;
 else
 product:=r->>'product';
 if product is not null then
 insert into sellerpiece_r325_20261026.automation_v3_listings as target(tenant_id,product_id,version) values(tenant,product,1) on conflict(tenant_id,product_id) do update set version=target.version+1;
 end if;
 end if;
 end loop;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
create trigger automation_v3_product_input after insert or update or delete on sellerpiece_r325_20261026.products for each row execute function sellerpiece_r325_20261026_private.automation_v3_invalidate();
create trigger automation_v3_cost_input after insert or update or delete on sellerpiece_r325_20261026.cost_history for each row execute function sellerpiece_r325_20261026_private.automation_v3_invalidate();
create trigger automation_v3_order_input after insert or update or delete on sellerpiece_r325_20261026.orders for each row execute function sellerpiece_r325_20261026_private.automation_v3_invalidate();
create trigger automation_v3_preferences_input after insert or update or delete on sellerpiece_r325_20261026.preferences for each row execute function sellerpiece_r325_20261026_private.automation_v3_invalidate();
create trigger automation_v3_account_input after insert or update or delete on sellerpiece_r325_20261026_private.credentials for each row execute function sellerpiece_r325_20261026_private.automation_v3_invalidate();
create function sellerpiece_r325_20261026.automation_v3_page(p_tenant uuid,p_actor uuid,p_kind text,p_before bigint default null,p_limit int default 50,p_entity text default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare items jsonb; cursor text; h sellerpiece_r325_20261026.automation_v3_control;
begin
 perform sellerpiece_r325_20261026_private.automation_v3_authorize(p_tenant,p_actor,false);
 if p_limit is null or p_limit not between 1 and 100 or p_before<=0 or length(p_entity)>200 then raise exception 'Invalid history page';end if;
 if p_kind is null or p_kind not in ('rules','assignments','models','modelHistory','observations','campaigns','adGroups','targets','searchTerms','ppcRules','proposals','executions','approvals') then raise exception 'Invalid page kind';end if;
 select * into strict h from sellerpiece_r325_20261026.automation_v3_control where tenant_id=p_tenant and active;
 with rows as(select id,version,data,sequence from sellerpiece_r325_20261026.automation_v3_records where tenant_id=p_tenant and kind=p_kind and (p_entity is null or entity_id=p_entity) and (p_before is null or sequence<p_before) order by sequence desc limit p_limit+1),
 numbered as(select *,row_number() over(order by sequence desc) n from rows)
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'version',version,'data',data,'sequence',sequence::text) order by sequence desc) filter(where n<=p_limit),'[]'::jsonb),case when count(*)>p_limit then min(sequence) filter(where n<=p_limit)::text else null end into items,cursor from numbered;
 return jsonb_build_object('items',items,'nextCursor',cursor,'configVersion',h.config_version);
end $$;
create function sellerpiece_r325_20261026.deactivate_automation_v3(p_tenant uuid,p_actor uuid,p_generation bigint) returns void
language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r325_20261026.automation_v3_control; s jsonb; actual bigint; hash text; archive sellerpiece_r325_20261026.automation_v3_archive;
begin
 perform sellerpiece_r325_20261026_private.automation_v3_authorize(p_tenant,p_actor,true);
 select * into strict h from sellerpiece_r325_20261026.automation_v3_control where tenant_id=p_tenant and active for update;
 if h.generation is distinct from p_generation then raise exception 'Normalized state changed';end if;
 select revision,encode(sha256(convert_to(data::text,'UTF8')),'hex') into strict actual,hash from sellerpiece_r325_20261026.automation_state where tenant_id=p_tenant for update;
 select * into strict archive from sellerpiece_r325_20261026.automation_v3_archive where tenant_id=p_tenant;
 if actual is distinct from archive.source_revision or hash is distinct from archive.source_hash then raise exception 'Archived legacy source changed';end if;
 s:=sellerpiece_r325_20261026.automation_v3_export(p_tenant,p_actor)||jsonb_build_object('revision',actual+1);
 update sellerpiece_r325_20261026.automation_v3_control set active=false where tenant_id=p_tenant;
 perform sellerpiece_r325_20261026.save_automation_state(p_tenant,actual,s,p_actor);
 if (select data from sellerpiece_r325_20261026.automation_state where tenant_id=p_tenant) is distinct from s then raise exception 'Rollback materialization mismatch';end if;
 insert into sellerpiece_r325_20261026.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_v3_deactivated',h.generation::text);
end $$;
revoke all on function sellerpiece_r325_20261026_private.automation_v3_immutable(),sellerpiece_r325_20261026_private.automation_v3_invalidate(),sellerpiece_r325_20261026.automation_v3_page(uuid,uuid,text,bigint,int,text),sellerpiece_r325_20261026.deactivate_automation_v3(uuid,uuid,bigint) from public,anon,authenticated;
grant execute on function sellerpiece_r325_20261026_private.automation_v3_immutable(),sellerpiece_r325_20261026_private.automation_v3_invalidate(),sellerpiece_r325_20261026.automation_v3_page(uuid,uuid,text,bigint,int,text),sellerpiece_r325_20261026.deactivate_automation_v3(uuid,uuid,bigint) to service_role;

create function sellerpiece_r325_20261026_private.automation_v3_financial_guard() returns trigger language plpgsql security invoker set search_path='' as $$begin
 if new.kind not in ('models','modelHistory') then return new;end if;
 if new.entity_id is distinct from new.data->>'productId' then raise exception 'Financial record identity mismatch';end if;
 perform 1 from sellerpiece_r325_20261026.automation_v3_control where tenant_id=new.tenant_id and active for update;
 if new.data#>>'{financial,revision}' is not null and exists(select 1 from sellerpiece_r325_20261026.automation_v3_records x
 where x.tenant_id=new.tenant_id and x.kind in ('models','modelHistory') and x.entity_id=new.entity_id
 and x.data#>>'{financial,revision}'=new.data#>>'{financial,revision}' and x.data->'financial' is distinct from new.data->'financial') then raise exception 'Conflicting financial history';end if;
 if tg_op='UPDATE' and old.kind='models' and old.data->'financial' is not null and old.data->'financial'<>'null'::jsonb and old.data->'financial' is distinct from new.data->'financial' then
 if not exists(select 1 from sellerpiece_r325_20261026.automation_v3_records x where x.tenant_id=old.tenant_id and x.kind='modelHistory' and x.entity_id=old.entity_id and x.data=old.data) then raise exception 'Preserve prior financial model before replacement';end if;
 if new.data#>>'{financial,revision}' is not null and (new.data#>>'{financial,revision}')::bigint<=(old.data#>>'{financial,revision}')::bigint then raise exception 'Financial revision must advance';end if;
 end if;
 return new;
end $$;
create trigger automation_v3_financial_guard before insert or update on sellerpiece_r325_20261026.automation_v3_records for each row execute function sellerpiece_r325_20261026_private.automation_v3_financial_guard();
revoke all on function sellerpiece_r325_20261026_private.automation_v3_financial_guard() from public,anon,authenticated;
grant execute on function sellerpiece_r325_20261026_private.automation_v3_financial_guard() to service_role;

commit;

begin;
-- Dormant repository read path. No activation or backfill occurs in this migration.
create index orders_by_listing_period on sellerpiece_r325_20261026.orders(tenant_id,(data->>'productId'),order_date);
create function sellerpiece_r325_20261026.automation_v3_edit_context(p_tenant uuid,p_actor uuid,p_products text[],p_now timestamptz)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r325_20261026.automation_v3_control; products jsonb; records jsonb; orders jsonb; prefs jsonb; versions jsonb; local_day date;
begin
 perform sellerpiece_r325_20261026_private.automation_v3_authorize(p_tenant,p_actor,true);
 if p_products is null or cardinality(p_products) not between 1 and 100 or cardinality(p_products)<>(select count(distinct x) from unnest(p_products) x)
 or exists(select 1 from unnest(p_products) x where x is null or length(x) not between 1 and 200) or p_now is null then raise exception 'Invalid selected listings';end if;
 -- Pin the version header while reading a consistent decision-input set. Every relevant
 -- writer advances or locks this header before it can commit its input changes.
 select * into strict h from sellerpiece_r325_20261026.automation_v3_control where tenant_id=p_tenant and active for share;
 select coalesce(data,'{"timezone":"Asia/Calcutta","businessName":"Seller workspace","lowStockDays":30}'::jsonb) into prefs from sellerpiece_r325_20261026.preferences where tenant_id=p_tenant;
 prefs:=coalesce(prefs,'{"timezone":"Asia/Calcutta","businessName":"Seller workspace","lowStockDays":30}'::jsonb);
 local_day:=(p_now at time zone coalesce(prefs->>'timezone','Asia/Calcutta'))::date;
 select jsonb_agg(data order by id) into products from sellerpiece_r325_20261026.products where tenant_id=p_tenant and id=any(p_products);
 if coalesce(jsonb_array_length(products),0)<>cardinality(p_products) then raise exception 'Listing unavailable in workspace';end if;
 select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'id',id,'version',version,'data',data) order by sequence),'[]') into records from
 (select * from sellerpiece_r325_20261026.automation_v3_records where tenant_id=p_tenant and (kind='rules' or (kind='assignments' and entity_id=any(p_products))) order by sequence limit 1101) r;
 if jsonb_array_length(records)>1100 then raise exception 'Profile context capacity exceeded';end if;
 -- Enrollment captures the R1 baseline velocity. Fetch all qualifying rows or fail
 -- closed; a result cap must never silently change that baseline.
 select coalesce(jsonb_agg(data order by order_date,id),'[]') into orders from
 (select id,order_date,data from sellerpiece_r325_20261026.orders where tenant_id=p_tenant and data->>'productId'=any(p_products) and order_date between local_day-179 and least(local_day,(p_now at time zone 'UTC')::date) order by order_date,id limit 10001) o;
 if jsonb_array_length(orders)>10000 then raise exception 'Order context capacity exceeded';end if;
 select jsonb_agg(jsonb_build_object('productId',product_id,'version',version) order by product_id) into versions from sellerpiece_r325_20261026.automation_v3_listings where tenant_id=p_tenant and product_id=any(p_products);
 if coalesce(jsonb_array_length(versions),0)<>cardinality(p_products) then raise exception 'Listing version unavailable';end if;
 return jsonb_build_object('tenantId',p_tenant,'configVersion',h.config_version,'generation',h.generation,'config',h.config,'products',products,'records',records,'orders',orders,'preferences',prefs,'listingVersions',versions);
end $$;
create function sellerpiece_r325_20261026.automation_v3_replay(p_tenant uuid,p_actor uuid,p_event uuid,p_intent jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r sellerpiece_r325_20261026.automation_v3_receipts; hash text;
begin
 perform sellerpiece_r325_20261026_private.automation_v3_authorize(p_tenant,p_actor,true);
 if p_event is null or p_intent is null or octet_length(p_intent::text)>262144 then raise exception 'Invalid intent';end if;
 select * into r from sellerpiece_r325_20261026.automation_v3_receipts where tenant_id=p_tenant and id=p_event;
 if not found then return null;end if;
 hash:=encode(sha256(convert_to(jsonb_build_object('actor',p_actor,'intent',p_intent)::text,'UTF8')),'hex');
 if r.intent_hash is distinct from hash then raise exception 'Idempotency intent changed';end if;
 return r.response;
end $$;
revoke all on function sellerpiece_r325_20261026.automation_v3_edit_context(uuid,uuid,text[],timestamptz),sellerpiece_r325_20261026.automation_v3_replay(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function sellerpiece_r325_20261026.automation_v3_edit_context(uuid,uuid,text[],timestamptz),sellerpiece_r325_20261026.automation_v3_replay(uuid,uuid,uuid,jsonb) to service_role;
commit;

begin;
create or replace function sellerpiece_r325_20261026_private.automation_v3_invalidate() returns trigger language plpgsql security definer set search_path='' as $$
declare previous jsonb; current_value jsonb; r jsonb; tenant uuid; product text;
begin
 if tg_op<>'INSERT' then previous:=to_jsonb(old);end if;
 if tg_op<>'DELETE' then current_value:=to_jsonb(new);end if;
 for r in select distinct jsonb_build_object('tenant_id',value->>'tenant_id','product',case tg_table_name when 'products' then value->>'id' when 'cost_history' then value->>'product_id' when 'orders' then value->'data'->>'productId' else null end)
 from jsonb_array_elements(jsonb_build_array(previous,current_value)) where value is distinct from 'null'::jsonb loop
 tenant:=(r->>'tenant_id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||tenant::text,0));
 if current_setting('role',true) in ('anon','authenticated') and not exists(select 1 from sellerpiece_r325_20261026.memberships m join sellerpiece_r325_20261026.account_profiles a on a.user_id=m.user_id where m.tenant_id=tenant and m.user_id=(select auth.uid()) and m.role in ('owner','admin') and a.approval='approved' and (select sellerpiece_r325_20261026_private.active_seller_session())) then raise exception 'Workspace access denied';end if;
 perform 1 from sellerpiece_r325_20261026.automation_v3_control where tenant_id=tenant and active for update;
 if not found then continue;end if;
 if tg_table_name in ('preferences','credentials','campaigns') then
 update sellerpiece_r325_20261026.automation_v3_control set config_version=config_version+1,generation=generation+1 where tenant_id=tenant;
 else
 product:=r->>'product';
 if product is not null then
 insert into sellerpiece_r325_20261026.automation_v3_listings as target(tenant_id,product_id,version) values(tenant,product,1) on conflict(tenant_id,product_id) do update set version=target.version+1;
 end if;
 end if;
 end loop;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
-- PPC safety now reads authoritative campaign metrics as well as normalized
-- settings. Those inputs must invalidate the same header used at commit.
create trigger automation_v3_campaign_input after insert or update or delete on sellerpiece_r325_20261026.campaigns
for each row execute function sellerpiece_r325_20261026_private.automation_v3_invalidate();
-- Current-state hydration is separate from cursor history. This function never
-- reads canonical JSON or activates a tenant. A bounded overflow rejects.
create function sellerpiece_r325_20261026.automation_v3_snapshot(p_tenant uuid,p_actor uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r325_20261026.automation_v3_control; s jsonb; k text; rows jsonb; versions jsonb; result jsonb;
begin
 perform sellerpiece_r325_20261026_private.automation_v3_authorize(p_tenant,p_actor,false);
 select * into strict h from sellerpiece_r325_20261026.automation_v3_control where tenant_id=p_tenant and active for share;
 s:=h.config||jsonb_build_object('revision',h.generation,'modelHistory','[]'::jsonb,'approvals','[]'::jsonb);
 foreach k in array array['rules','assignments','models','campaigns','adGroups','targets','searchTerms','ppcRules'] loop
   select coalesce(jsonb_agg(data order by sequence),'[]') into rows from
   (select data,sequence from sellerpiece_r325_20261026.automation_v3_records where tenant_id=p_tenant and kind=k order by sequence limit 10001) r;
   if jsonb_array_length(rows)>10000 then raise exception 'Current state capacity exceeded';end if;
   s:=s||jsonb_build_object(k,rows);
 end loop;
 -- Only the latest observation is needed for current decisions. Retained offer
 -- and decision histories remain reachable by the existing indexed cursor RPC.
 select coalesce(jsonb_agg(data order by sequence),'[]') into rows from
 (select distinct on (entity_id) data,sequence from sellerpiece_r325_20261026.automation_v3_records where tenant_id=p_tenant and kind='observations'
 order by entity_id,(data->>'observedAt')::timestamptz desc nulls last,id desc limit 10001) r;
 if jsonb_array_length(rows)>10000 then raise exception 'Observation capacity exceeded';end if;
 s:=s||jsonb_build_object('observations',rows);
 foreach k in array array['proposals','executions'] loop
   select coalesce(jsonb_agg(data order by sequence),'[]') into rows from
   (select data,sequence from sellerpiece_r325_20261026.automation_v3_records where tenant_id=p_tenant and kind=k order by sequence desc limit 50) r;
   s:=s||jsonb_build_object(k,rows);
 end loop;
 select coalesce(jsonb_object_agg(product_id,version),'{}') into versions from
 (select product_id,version from sellerpiece_r325_20261026.automation_v3_listings where tenant_id=p_tenant order by product_id limit 10001) v;
 if (select count(*) from jsonb_object_keys(versions))>10000 then raise exception 'Listing capacity exceeded';end if;
 result:=jsonb_build_object('state',s,'generation',h.generation,'configVersion',h.config_version,'listingVersions',versions,
 'financialRevisions',(select coalesce(jsonb_object_agg(entity_id,revision),'{}') from
 (select m.entity_id,max(coalesce((v.data->'financial'->>'revision')::bigint,(v.data->>'reviewedRevision')::bigint,0)) revision
 from sellerpiece_r325_20261026.automation_v3_records m join sellerpiece_r325_20261026.automation_v3_records v on v.tenant_id=m.tenant_id and v.entity_id=m.entity_id and v.kind in ('models','modelHistory')
 where m.tenant_id=p_tenant and m.kind='models' and coalesce(m.data->'financial','null'::jsonb)='null'::jsonb group by m.entity_id) revisions));
 if octet_length(result::text)>33554432 then raise exception 'Current state capacity exceeded';end if;
 return result;
end $$;
revoke all on function sellerpiece_r325_20261026.automation_v3_snapshot(uuid,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r325_20261026.automation_v3_snapshot(uuid,uuid) to service_role;
-- Decision contexts contain exact selected histories and all global daily
-- successes. Capacity rejects, never truncates decision evidence. Global PPC
-- entities remain bounded and intact for aggregate budget validation.
create function sellerpiece_r325_20261026.automation_v3_decision_context(p_tenant uuid,p_actor uuid,p_products text[],p_now timestamptz,p_config_only boolean default false) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r325_20261026.automation_v3_control; s jsonb; k text; records jsonb; rows jsonb; products jsonb; orders jsonb; costs jsonb; prefs jsonb; versions jsonb; account jsonb; day date; result jsonb; campaigns jsonb;
begin
 perform sellerpiece_r325_20261026_private.automation_v3_authorize(p_tenant,p_actor,false);
 if p_now is null or p_products is null or cardinality(p_products)>100 or cardinality(p_products)<>(select count(distinct x) from unnest(p_products) x)
 or exists(select 1 from unnest(p_products) x where x is null or length(x) not between 1 and 200) then raise exception 'Invalid selected listings';end if;
 select * into strict h from sellerpiece_r325_20261026.automation_v3_control where tenant_id=p_tenant and active for share;
 select data into prefs from sellerpiece_r325_20261026.preferences where tenant_id=p_tenant;
 prefs:=coalesce(prefs,'{"timezone":"Asia/Calcutta","businessName":"Seller workspace","lowStockDays":30}'::jsonb);
 day:=(p_now at time zone coalesce(prefs->>'timezone','Asia/Calcutta'))::date;
 select coalesce(jsonb_agg(data order by id),'[]') into products from sellerpiece_r325_20261026.products where tenant_id=p_tenant and id=any(p_products);
 if jsonb_array_length(products)<>cardinality(p_products) then raise exception 'Listing unavailable';end if;
 select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'id',id,'version',version,'data',data) order by sequence),'[]') into records from
 (select * from sellerpiece_r325_20261026.automation_v3_records where tenant_id=p_tenant and not p_config_only and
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
 (select id,order_date,data from sellerpiece_r325_20261026.orders where tenant_id=p_tenant and data->>'productId'=any(p_products) and order_date between day-179 and least(day,(p_now at time zone 'UTC')::date) order by order_date,id limit 10001) o;
 if jsonb_array_length(orders)>10000 then raise exception 'Order context capacity exceeded';end if;
 select coalesce(jsonb_agg(jsonb_build_object('productId',product_id,'date',effective_date,'cost',unit_cost,'currency',currency)),'[]') into costs from
 (select * from sellerpiece_r325_20261026.cost_history where tenant_id=p_tenant and product_id=any(p_products) order by product_id,effective_date limit 10001) c;
 if jsonb_array_length(costs)>10000 then raise exception 'Cost context capacity exceeded';end if;
 select coalesce(jsonb_agg(jsonb_build_object('productId',product_id,'version',version) order by product_id),'[]') into versions from sellerpiece_r325_20261026.automation_v3_listings where tenant_id=p_tenant and product_id=any(p_products);
 if jsonb_array_length(versions)<>cardinality(p_products) then raise exception 'Listing version unavailable';end if;
 select jsonb_build_object('sellerId',seller_id,'marketplace',marketplace,'revision',updated_at) into account from sellerpiece_r325_20261026_private.credentials where tenant_id=p_tenant and provider='sp' and seller_id is not null;
 -- Preserve global same-currency daily spend even when approving one campaign.
 -- Selected campaign budgets also need the complete supported 90-day window.
 select coalesce(jsonb_agg(data order by id),'[]') into campaigns from
 (select c.id,c.data||jsonb_build_object('daily',(select coalesce(jsonb_agg(d order by d->>'date'),'[]')
 from jsonb_array_elements(coalesce(c.data->'daily','[]'::jsonb)) d
 where d->>'date'=(p_now at time zone 'UTC')::date::text or
 (c.id in (select value->>'id' from jsonb_array_elements(s->'campaigns') where value->>'productId'=any(p_products))
 and d->>'date' between ((p_now at time zone 'UTC')::date-89)::text and (p_now at time zone 'UTC')::date::text))) data
 from sellerpiece_r325_20261026.campaigns c where c.tenant_id=p_tenant and not p_config_only order by c.id limit 10001) c;
 if jsonb_array_length(campaigns)>10000 then raise exception 'Campaign context capacity exceeded';end if;
 result:=jsonb_build_object('generation',h.generation,'configVersion',h.config_version,'listingVersions',versions,'records',records,
 'workspace',jsonb_build_object('version',1,'mode','live','tenantId',p_tenant,'products',products,'orders',orders,'costPeriods',costs,'preferences',prefs,'repricerAccount',account,
 'events','[]'::jsonb,'expenses','[]'::jsonb,'campaigns',campaigns,'purchaseOrders','[]'::jsonb,'dismissedAlerts','[]'::jsonb,'updatedAt',null,'automation',s),
 'usedRules',(select coalesce(jsonb_agg(r.id),'[]') from sellerpiece_r325_20261026.automation_v3_records r where r.tenant_id=p_tenant and r.kind='rules' and not p_config_only and
 exists(select 1 from sellerpiece_r325_20261026.automation_v3_records a where a.tenant_id=p_tenant and
 ((a.kind='assignments' and a.data->'ruleIds' ? r.id) or (a.kind='proposals' and a.data->>'ruleId'=r.id and a.data->>'status'='Recommended')))));
 if octet_length(result::text)>4194304 then raise exception 'Decision context capacity exceeded';end if;
 return result;
end $$;
-- Pin the exact generation used for global counters and approvals before the
-- original atomic CAS/receipt commit. Independent listing edits retain their
-- existing per-listing concurrency semantics.
create function sellerpiece_r325_20261026.automation_v3_decision_commit(p_tenant uuid,p_actor uuid,p_event uuid,p_intent jsonb,p_generation bigint,p_config_version bigint,p_versions jsonb,p_changes jsonb,p_config jsonb default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r325_20261026.automation_v3_control; replay jsonb;
begin
 perform sellerpiece_r325_20261026_private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant::text,0));
 select * into strict h from sellerpiece_r325_20261026.automation_v3_control where tenant_id=p_tenant and active for update;
 replay:=sellerpiece_r325_20261026.automation_v3_replay(p_tenant,p_actor,p_event,p_intent);
 if replay is not null then return replay;end if;
 if h.generation is distinct from p_generation then raise exception 'Decision inputs changed; reload';end if;
 return sellerpiece_r325_20261026.automation_v3_commit(p_tenant,p_actor,p_event,p_intent,p_config_version,p_versions,p_changes,p_config);
end $$;
revoke all on function sellerpiece_r325_20261026.automation_v3_decision_context(uuid,uuid,text[],timestamptz,boolean),sellerpiece_r325_20261026.automation_v3_decision_commit(uuid,uuid,uuid,jsonb,bigint,bigint,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function sellerpiece_r325_20261026.automation_v3_decision_context(uuid,uuid,text[],timestamptz,boolean),sellerpiece_r325_20261026.automation_v3_decision_commit(uuid,uuid,uuid,jsonb,bigint,bigint,jsonb,jsonb,jsonb) to service_role;
-- Configuration audit events are not SKU decisions. All actual repricer
-- decisions retain the original SKU-version, immutable-history and CAS guards.
create or replace function sellerpiece_r325_20261026.automation_v3_commit(p_tenant uuid,p_actor uuid,p_event uuid,p_intent jsonb,p_config_version bigint,p_versions jsonb,p_changes jsonb,p_config jsonb default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r325_20261026.automation_v3_control; receipt sellerpiece_r325_20261026.automation_v3_receipts; intent_hash text; r jsonb; current_row sellerpiece_r325_20261026.automation_v3_records;
 key text; entity text; parent_module text; v_kind text; expected bigint; actual bigint; changed int:=0; global_change boolean:=false;
 before_changes int; touched text[]:='{}'; output jsonb:='[]'; versions jsonb; response jsonb;
begin
 perform sellerpiece_r325_20261026_private.automation_v3_authorize(p_tenant,p_actor,true);
 if p_event is null or p_intent is null or octet_length(p_intent::text)>262144 or jsonb_typeof(p_versions) is distinct from 'array' or jsonb_typeof(p_changes) is distinct from 'array'
 or octet_length(jsonb_build_object('intent',p_intent,'versions',p_versions,'changes',p_changes,'config',p_config)::text)>2097152 or octet_length(p_versions::text)>65536 or jsonb_array_length(p_versions)>100 or jsonb_array_length(p_changes)>1000 or octet_length(p_changes::text)>2097152 then raise exception 'Invalid bounded mutation';end if;
 intent_hash:=encode(sha256(convert_to(jsonb_build_object('actor',p_actor,'intent',p_intent)::text,'UTF8')),'hex');
 select * into strict h from sellerpiece_r325_20261026.automation_v3_control where tenant_id=p_tenant and active for update;
 select * into receipt from sellerpiece_r325_20261026.automation_v3_receipts where tenant_id=p_tenant and id=p_event;
 if found then
 if receipt.intent_hash is distinct from intent_hash then raise exception 'Idempotency intent changed';end if;
 return receipt.response;
 end if;
 if h.config_version is distinct from p_config_version then raise exception 'Configuration changed; reload';end if;
 if exists(select 1 from jsonb_array_elements(p_versions) x group by x->>'productId' having count(*)>1) or exists(select 1 from jsonb_array_elements(p_changes) x group by x->>'kind',x->>'id' having count(*)>1) then raise exception 'Duplicate mutation key';end if;
 for r in select value from jsonb_array_elements(p_versions) order by value->>'productId' loop
 if r->>'productId' is null or length(r->>'productId') not between 1 and 200 then raise exception 'Invalid bounded listing key';end if;
 select version into actual from sellerpiece_r325_20261026.automation_v3_listings where tenant_id=p_tenant and product_id=r->>'productId' for update;
 if not found or actual is distinct from (r->>'version')::bigint or not exists(select 1 from sellerpiece_r325_20261026.products where tenant_id=p_tenant and id=r->>'productId') then raise exception 'Listing changed or unavailable';end if;
 end loop;
 if p_config is not null then
 if jsonb_typeof(p_config) is distinct from 'object' or octet_length(p_config::text)>262144 or p_config ?| array['revision','rules','assignments','models','observations','executions','proposals','approvals','modelHistory','campaigns','adGroups','targets','searchTerms','ppcRules'] then raise exception 'Invalid configuration';end if;
 global_change:=p_config is distinct from h.config;
 end if;
 for r in select value from jsonb_array_elements(p_changes) order by case when value->>'kind'='modelHistory' then 0 else 1 end,value->>'kind',value->>'id' loop
 v_kind:=r->>'kind';key:=r->>'id';expected:=(r->>'expectedVersion')::bigint;before_changes:=changed;
 if v_kind is null or v_kind not in ('rules','assignments','models','modelHistory','observations','campaigns','adGroups','targets','searchTerms','ppcRules','proposals','executions','approvals') then raise exception 'Invalid record kind';end if;
 if key is null or length(key) not between 1 and 200 or expected is null or expected<0 then raise exception 'Invalid record version or key';end if;
 select * into current_row from sellerpiece_r325_20261026.automation_v3_records where tenant_id=p_tenant and automation_v3_records.kind=v_kind and id=key for update;
 actual:=case when found then current_row.version else 0 end;
 if r->'data' is null or r->'data'='null'::jsonb then
 if v_kind in ('models','modelHistory','observations','executions','approvals','proposals') then raise exception 'Immutable history';end if;
 if actual is distinct from expected then raise exception 'Record changed';end if;
 if actual>0 then
 entity:=current_row.entity_id;
 if v_kind in ('assignments','models') and not exists(select 1 from jsonb_array_elements(p_versions) v where v->>'productId'=entity) then raise exception 'Listing version required';end if;
 delete from sellerpiece_r325_20261026.automation_v3_records where tenant_id=p_tenant and automation_v3_records.kind=v_kind and id=key;
 changed:=changed+1;output:=output||jsonb_build_array(jsonb_build_object('kind',v_kind,'id',key,'deleted',true));
 if v_kind in ('assignments','models') then touched:=array_append(touched,entity);end if;
 end if;
 else
 if jsonb_typeof(r->'data') is distinct from 'object' or octet_length((r->'data')::text)>262144 then raise exception 'Invalid record data';end if;
 if v_kind in ('proposals','executions') and r->'data' ? 'productId' and r->'data' ? 'entityId' and r->'data'->>'productId' is distinct from r->'data'->>'entityId' then raise exception 'Conflicting record identity';end if;
 entity:=case when v_kind in ('proposals','executions') then r->'data'->>'entityId' else r->'data'->>'productId' end;
 if v_kind='approvals' and actual=0 then
 select x.entity_id,x.data->>'module' into entity,parent_module from sellerpiece_r325_20261026.automation_v3_records x where x.tenant_id=p_tenant and x.kind='proposals' and x.id=r->'data'->>'proposalId';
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
 insert into sellerpiece_r325_20261026.automation_v3_records as target(tenant_id,kind,id,entity_id,version,data) values(p_tenant,v_kind,key,entity,actual+1,r->'data')
 on conflict(tenant_id,kind,id) do update set version=excluded.version,data=excluded.data,entity_id=excluded.entity_id;
 changed:=changed+1;output:=output||jsonb_build_array(jsonb_build_object('kind',v_kind,'id',key,'data',r->'data','version',actual+1));
 if v_kind in ('assignments','models','observations') then touched:=array_append(touched,entity);end if;
 end if;
 end if;
 if changed>before_changes and v_kind in ('rules','campaigns','adGroups','targets','searchTerms','ppcRules') then global_change:=true;end if;
 end loop;
 -- Only actual input changes invalidate a SKU; proposal/status history is not input.
 update sellerpiece_r325_20261026.automation_v3_listings set version=version+1 where tenant_id=p_tenant and product_id=any(touched);
 update sellerpiece_r325_20261026.automation_v3_control set config=coalesce(p_config,config),config_version=config_version+case when global_change then 1 else 0 end,
 generation=generation+case when changed>0 or global_change then 1 else 0 end,
 collections=(select array_agg(distinct k) from unnest(collections||(select coalesce(array_agg(distinct value->>'kind'),'{}') from jsonb_array_elements(p_changes))) k)
 where tenant_id=p_tenant returning * into h;
 select coalesce(jsonb_object_agg(product_id,version),'{}') into versions from sellerpiece_r325_20261026.automation_v3_listings where tenant_id=p_tenant and product_id in(select value->>'productId' from jsonb_array_elements(p_versions));
 response:=jsonb_build_object('version',3,'generation',h.generation,'configVersion',h.config_version,'listingVersions',versions,'changes',output,'changedRows',changed,'config',case when global_change then h.config else null end);
 insert into sellerpiece_r325_20261026.automation_v3_receipts(tenant_id,id,intent_hash,response) values(p_tenant,p_event,intent_hash,response);
 insert into sellerpiece_r325_20261026.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_v3_mutation',p_event::text);
 return response;
end $$;
commit;

begin;
-- UI bootstrap: current shared state, lightweight catalog metadata stays in the
-- existing workspace loader. Financial/offer bodies are listing-detail reads.
create function sellerpiece_r325_20261026.automation_v3_bootstrap(p_tenant uuid,p_actor uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r325_20261026.automation_v3_control; s jsonb; k text; rows jsonb; versions jsonb; result jsonb;
begin
 perform sellerpiece_r325_20261026_private.automation_v3_authorize(p_tenant,p_actor,false);
 select * into strict h from sellerpiece_r325_20261026.automation_v3_control where tenant_id=p_tenant and active for share;
 s:=h.config||jsonb_build_object('revision',h.generation,'modelHistory','[]'::jsonb,'approvals','[]'::jsonb,'observations','[]'::jsonb,'models','[]'::jsonb);
 foreach k in array array['rules','assignments','campaigns','adGroups','targets','searchTerms','ppcRules'] loop
  select coalesce(jsonb_agg(data order by sequence),'[]') into rows from
   (select data,sequence from sellerpiece_r325_20261026.automation_v3_records where tenant_id=p_tenant and kind=k order by sequence limit 10001) r;
  if jsonb_array_length(rows)>10000 then raise exception 'Current state capacity exceeded';end if;
  s:=s||jsonb_build_object(k,rows);
 end loop;
 -- PPC only consumes legacy flat estimates. Preserve their exact fields and
 -- invalidated confirmation, never make an omitted reviewed model actionable.
 select coalesce(jsonb_agg((data-'financial')||jsonb_build_object('reviewedRevision',greatest(coalesce((data->'financial'->>'revision')::bigint,0),coalesce((data->>'reviewedRevision')::bigint,0))) order by sequence),'[]') into rows from
 (select m.data,m.sequence from sellerpiece_r325_20261026.automation_v3_records m where m.tenant_id=p_tenant and m.kind='models'
 and exists(select 1 from sellerpiece_r325_20261026.automation_v3_records c where c.tenant_id=p_tenant and c.kind='campaigns' and c.data->>'productId'=m.entity_id) order by m.sequence limit 10001) m;
 if jsonb_array_length(rows)>10000 then raise exception 'Model capacity exceeded';end if;
 s:=s||jsonb_build_object('models',rows);
 foreach k in array array['proposals','executions'] loop
  select coalesce(jsonb_agg(data order by sequence),'[]') into rows from
   (select data,sequence from sellerpiece_r325_20261026.automation_v3_records where tenant_id=p_tenant and kind=k order by sequence desc limit 50) r;
  s:=s||jsonb_build_object(k,rows);
 end loop;
 select coalesce(jsonb_object_agg(product_id,version),'{}') into versions from
 (select product_id,version from sellerpiece_r325_20261026.automation_v3_listings where tenant_id=p_tenant order by product_id limit 10001) v;
 if (select count(*) from jsonb_object_keys(versions))>10000 then raise exception 'Listing capacity exceeded';end if;
 result:=jsonb_build_object('state',s,'generation',h.generation,'configVersion',h.config_version,'listingVersions',versions,'details','lazy','actorId',p_actor);
 if octet_length(result::text)>4194304 then raise exception 'Bootstrap capacity exceeded';end if;
 return result;
end $$;
create function sellerpiece_r325_20261026.automation_v3_details(p_tenant uuid,p_actor uuid,p_products text[]) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r325_20261026.automation_v3_control; models jsonb; observations jsonb; versions jsonb; result jsonb;
begin
 perform sellerpiece_r325_20261026_private.automation_v3_authorize(p_tenant,p_actor,false);
 if p_products is null or cardinality(p_products)<1 or cardinality(p_products)>100
 or cardinality(p_products)<>(select count(distinct x) from unnest(p_products) x) then raise exception 'Invalid detail selection (1-100 listings)';end if;
 select * into strict h from sellerpiece_r325_20261026.automation_v3_control where tenant_id=p_tenant and active for share;
 select coalesce(jsonb_object_agg(product_id,version),'{}') into versions from sellerpiece_r325_20261026.automation_v3_listings where tenant_id=p_tenant and product_id=any(p_products);
 if (select count(*) from jsonb_object_keys(versions))<>cardinality(p_products)
 or (select count(*) from sellerpiece_r325_20261026.products where tenant_id=p_tenant and id=any(p_products))<>cardinality(p_products) then raise exception 'Listing unavailable';end if;
 select coalesce(jsonb_agg(data order by entity_id),'[]') into models from sellerpiece_r325_20261026.automation_v3_records where tenant_id=p_tenant and kind='models' and entity_id=any(p_products);
 select coalesce(jsonb_agg(data order by entity_id),'[]') into observations from
 (select distinct on(entity_id) data,entity_id from sellerpiece_r325_20261026.automation_v3_records where tenant_id=p_tenant and kind='observations' and entity_id=any(p_products)
 order by entity_id,(data->>'observedAt')::timestamptz desc nulls last,id desc) o;
 result:=jsonb_build_object('tenantId',p_tenant,'actorId',p_actor,'state',jsonb_build_object('models',models,'observations',observations),
 'generation',h.generation,'configVersion',h.config_version,'listingVersions',versions,
 'financialRevisions',(select coalesce(jsonb_object_agg(entity_id,revision),'{}') from
 (select entity_id,max(coalesce((data->'financial'->>'revision')::bigint,(data->>'reviewedRevision')::bigint,0)) revision
 from sellerpiece_r325_20261026.automation_v3_records where tenant_id=p_tenant and entity_id=any(p_products) and kind in ('models','modelHistory') group by entity_id) revisions));
 if octet_length(result::text)>4194304 then raise exception 'Detail capacity exceeded';end if;
 return result;
end $$;
revoke all on function sellerpiece_r325_20261026.automation_v3_bootstrap(uuid,uuid),sellerpiece_r325_20261026.automation_v3_details(uuid,uuid,text[]) from public,anon,authenticated;
grant execute on function sellerpiece_r325_20261026.automation_v3_bootstrap(uuid,uuid),sellerpiece_r325_20261026.automation_v3_details(uuid,uuid,text[]) to service_role;
commit;

begin;
-- Server-only durable intent. Browser recovery stores identifiers, never bodies.
create table if not exists sellerpiece_r325_20261026.automation_v325_operations (
 tenant_id uuid not null references sellerpiece_r325_20261026.tenants(id) on delete cascade,
 id uuid not null, actor_id uuid not null references sellerpiece_r325_20261026.users(id),
 payload jsonb, offers boolean not null default false, intent_hash text, action_type text,
 state text not null check(state in ('pending','completed','cancelled','expired')),
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default clock_timestamp()+interval '24 hours',
 primary key(tenant_id,id),
 check(state<>'pending' or (payload is not null and intent_hash is not null))
);
alter table sellerpiece_r325_20261026.automation_v325_operations enable row level security;
revoke all on sellerpiece_r325_20261026.automation_v325_operations from public,anon,authenticated,service_role;
grant select,insert,update on sellerpiece_r325_20261026.automation_v325_operations to service_role;
create index if not exists automation_v325_actor_pending on sellerpiece_r325_20261026.automation_v325_operations(tenant_id,actor_id,created_at) where state='pending';

create or replace function sellerpiece_r325_20261026.automation_v325_operation(p_tenant uuid,p_actor uuid,p_event uuid,p_resume boolean default false) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare o sellerpiece_r325_20261026.automation_v325_operations; r sellerpiece_r325_20261026.automation_v3_receipts; result jsonb;
begin
 perform sellerpiece_r325_20261026_private.automation_v3_authorize(p_tenant,p_actor,p_resume);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 select * into o from sellerpiece_r325_20261026.automation_v325_operations where tenant_id=p_tenant and id=p_event for update;
 if not found then return jsonb_build_object('eventId',p_event,'status','missing');end if;
 if o.actor_id<>p_actor then raise exception 'Operation unavailable';end if;
 select * into r from sellerpiece_r325_20261026.automation_v3_receipts where tenant_id=p_tenant and id=p_event;
 if found then
  if r.intent_hash is distinct from o.intent_hash then raise exception 'Idempotency intent changed';end if;
  return jsonb_build_object('eventId',p_event,'status','completed','actionType',o.action_type,'receipt',r.response);
 end if;
 if o.state='pending' and o.expires_at<=clock_timestamp() then
  update sellerpiece_r325_20261026.automation_v325_operations set state='expired',payload=null where tenant_id=p_tenant and id=p_event;
  o.state:='expired';
 end if;
 result:=jsonb_build_object('eventId',p_event,'status',o.state,'actionType',o.action_type,'offers',o.offers,'createdAt',o.created_at);
 if p_resume and o.state='pending' then result:=result||jsonb_build_object('payload',o.payload);end if;
 return result;
end $$;

create or replace function sellerpiece_r325_20261026.automation_v325_prepare(p_tenant uuid,p_actor uuid,p_event uuid,p_payload jsonb,p_offers boolean default false) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare o sellerpiece_r325_20261026.automation_v325_operations; hash text;
begin
 perform sellerpiece_r325_20261026_private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 -- The existing bounded writer locks this header before its receipt. Share its
 -- lock even for unknown IDs, so cancellation cannot race an absent operation.
 perform 1 from sellerpiece_r325_20261026.automation_v3_control where tenant_id=p_tenant and active for update;
 if not found then raise exception 'Normalized authority unavailable';end if;
 if p_event is null or p_payload is null or jsonb_typeof(p_payload)<>'object' or p_offers is null
 or p_payload->>'eventId' is distinct from p_event::text or octet_length(p_payload::text)>262144 then raise exception 'Invalid operation payload';end if;
 hash:=encode(sha256(convert_to(jsonb_build_object('actor',p_actor,'intent',(p_payload-'eventId')||case when p_offers then '{"operation":"observation"}'::jsonb else '{}'::jsonb end)::text,'UTF8')),'hex');
 select * into o from sellerpiece_r325_20261026.automation_v325_operations where tenant_id=p_tenant and id=p_event for update;
 if found then
  if o.actor_id<>p_actor then raise exception 'Operation unavailable';end if;
  if o.state in ('cancelled','expired') then raise exception 'Operation %',o.state;end if;
  if o.intent_hash is distinct from hash or o.offers<>p_offers then raise exception 'Idempotency intent changed';end if;
  return sellerpiece_r325_20261026.automation_v325_operation(p_tenant,p_actor,p_event,true);
 end if;
 if exists(select 1 from sellerpiece_r325_20261026.automation_v3_receipts where tenant_id=p_tenant and id=p_event) then raise exception 'Operation event unavailable';end if;
 -- Bounded cleanup keeps expired request bodies out of pending discovery.
 update sellerpiece_r325_20261026.automation_v325_operations set state='expired',payload=null where tenant_id=p_tenant and id in
 (select id from sellerpiece_r325_20261026.automation_v325_operations where tenant_id=p_tenant and actor_id=p_actor and state='pending' and expires_at<=clock_timestamp() order by created_at limit 100);
 -- Stopping remains available even when another device fills the recovery queue.
 if p_payload->'action' is distinct from '{"type":"stop"}'::jsonb and
 (select count(*) from sellerpiece_r325_20261026.automation_v325_operations where tenant_id=p_tenant and actor_id=p_actor and state='pending')>=50 then raise exception 'Pending operation capacity exceeded';end if;
 insert into sellerpiece_r325_20261026.automation_v325_operations(tenant_id,id,actor_id,payload,offers,intent_hash,state,action_type) values(p_tenant,p_event,p_actor,p_payload,p_offers,hash,'pending',p_payload->'action'->>'type');
 return sellerpiece_r325_20261026.automation_v325_operation(p_tenant,p_actor,p_event,true);
end $$;

create or replace function sellerpiece_r325_20261026.automation_v325_cancel(p_tenant uuid,p_actor uuid,p_event uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare o sellerpiece_r325_20261026.automation_v325_operations;
begin
 perform sellerpiece_r325_20261026_private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 perform 1 from sellerpiece_r325_20261026.automation_v3_control where tenant_id=p_tenant for update;
 if not found then raise exception 'Normalized authority unavailable';end if;
 select * into o from sellerpiece_r325_20261026.automation_v325_operations where tenant_id=p_tenant and id=p_event for update;
 if found then
  if o.actor_id<>p_actor then raise exception 'Operation unavailable';end if;
  if exists(select 1 from sellerpiece_r325_20261026.automation_v3_receipts where tenant_id=p_tenant and id=p_event) then return sellerpiece_r325_20261026.automation_v325_operation(p_tenant,p_actor,p_event,false);end if;
  if o.state='pending' then
   update sellerpiece_r325_20261026.automation_v325_operations set state='cancelled',payload=null where tenant_id=p_tenant and id=p_event;
   insert into sellerpiece_r325_20261026.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_v325_cancelled',p_event::text);
  end if;
 else
  if exists(select 1 from sellerpiece_r325_20261026.automation_v3_receipts where tenant_id=p_tenant and id=p_event) then raise exception 'Operation event unavailable';end if;
  insert into sellerpiece_r325_20261026.automation_v325_operations(tenant_id,id,actor_id,state) values(p_tenant,p_event,p_actor,'cancelled');
  insert into sellerpiece_r325_20261026.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_v325_cancelled',p_event::text);
 end if;
 return sellerpiece_r325_20261026.automation_v325_operation(p_tenant,p_actor,p_event,false);
end $$;

create or replace function sellerpiece_r325_20261026.automation_v325_pending(p_tenant uuid,p_actor uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
begin
 perform sellerpiece_r325_20261026_private.automation_v3_authorize(p_tenant,p_actor,false);
 return (select coalesce(jsonb_agg(jsonb_build_object('eventId',id,'offers',offers,'createdAt',created_at,'status',case when expires_at<=clock_timestamp() then 'expired' else state end) order by created_at),'[]') from
 (select * from sellerpiece_r325_20261026.automation_v325_operations where tenant_id=p_tenant and actor_id=p_actor and state='pending' order by created_at limit 50) o);
end $$;

-- Existing writers insert the receipt in the same transaction as every effect.
-- Retain this guard during API rollback: a late legacy request must stay fenced.
create or replace function sellerpiece_r325_20261026_private.automation_v325_receipt_guard() returns trigger
language plpgsql security invoker set search_path='' as $$
declare o sellerpiece_r325_20261026.automation_v325_operations;
begin
 select * into o from sellerpiece_r325_20261026.automation_v325_operations where tenant_id=new.tenant_id and id=new.id for update;
 if not found then return new;end if;
 if o.state<>'pending' then raise exception 'Operation %',o.state;end if;
 if o.expires_at<=clock_timestamp() then raise exception 'Operation expired';end if;
 if o.intent_hash is distinct from new.intent_hash then raise exception 'Idempotency intent changed';end if;
 update sellerpiece_r325_20261026.automation_v325_operations set state='completed',payload=null where tenant_id=new.tenant_id and id=new.id;
 return new;
end $$;
do $$ begin
 if not exists(select 1 from pg_catalog.pg_trigger where tgrelid='sellerpiece_r325_20261026.automation_v3_receipts'::regclass and tgname='automation_v325_receipt_guard') then
  create trigger automation_v325_receipt_guard before insert on sellerpiece_r325_20261026.automation_v3_receipts for each row execute function sellerpiece_r325_20261026_private.automation_v325_receipt_guard();
 end if;
end $$;
revoke all on function sellerpiece_r325_20261026_private.automation_v325_receipt_guard() from public,anon,authenticated;
grant execute on function sellerpiece_r325_20261026_private.automation_v325_receipt_guard() to service_role;
revoke all on function sellerpiece_r325_20261026.automation_v325_prepare(uuid,uuid,uuid,jsonb,boolean),sellerpiece_r325_20261026.automation_v325_operation(uuid,uuid,uuid,boolean),sellerpiece_r325_20261026.automation_v325_cancel(uuid,uuid,uuid),sellerpiece_r325_20261026.automation_v325_pending(uuid,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r325_20261026.automation_v325_prepare(uuid,uuid,uuid,jsonb,boolean),sellerpiece_r325_20261026.automation_v325_operation(uuid,uuid,uuid,boolean),sellerpiece_r325_20261026.automation_v325_cancel(uuid,uuid,uuid),sellerpiece_r325_20261026.automation_v325_pending(uuid,uuid) to service_role;
commit;

begin;
-- Profiled bulk product UPDATE only. Other inputs retain their existing guards.
-- Transition tables retain all updated rows. Stable keys are incremented once;
-- key/tenant moves continue through the original row guard (old and new scope).
-- A moved key can overlap another row's old/new key. Record only those rare
-- moves in owner-only transactional scratch, then exclude every moved key.
-- Successful statements delete their scratch; statement/transaction failure
-- rolls it back. Trigger depth keeps nested statements independent.
create table sellerpiece_r325_20261026_private.automation_v325_moved_products(
 transaction_id xid8 not null,depth int not null,tenant_id uuid not null,product_id text not null,
 primary key(transaction_id,depth,tenant_id,product_id)
);
alter table sellerpiece_r325_20261026_private.automation_v325_moved_products enable row level security;
revoke all on sellerpiece_r325_20261026_private.automation_v325_moved_products from public,anon,authenticated,service_role;
create function sellerpiece_r325_20261026_private.automation_v325_capture_product_move() returns trigger
language plpgsql security definer set search_path='' as $$begin
 insert into sellerpiece_r325_20261026_private.automation_v325_moved_products values
 (pg_current_xact_id(),pg_trigger_depth(),old.tenant_id,old.id),(pg_current_xact_id(),pg_trigger_depth(),new.tenant_id,new.id) on conflict do nothing;
 return new;
end $$;
revoke all on function sellerpiece_r325_20261026_private.automation_v325_capture_product_move() from public,anon,authenticated;
grant execute on function sellerpiece_r325_20261026_private.automation_v325_capture_product_move() to service_role;
create function sellerpiece_r325_20261026_private.automation_v325_product_update() returns trigger
language plpgsql security definer set search_path='' as $$
declare tenant uuid;
begin
 for tenant in select distinct n.tenant_id from new_rows n join old_rows o on o.tenant_id=n.tenant_id and o.id=n.id
 where not exists(select 1 from sellerpiece_r325_20261026_private.automation_v325_moved_products m where m.transaction_id=pg_current_xact_id() and m.depth=pg_trigger_depth() and m.tenant_id=n.tenant_id and m.product_id=n.id) order by n.tenant_id loop
  -- Keep activation serialization even when there is no active header.
  perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||tenant::text,0));
  if current_setting('role',true) in ('anon','authenticated') and not exists(
   select 1 from sellerpiece_r325_20261026.memberships m join sellerpiece_r325_20261026.account_profiles a on a.user_id=m.user_id
   where m.tenant_id=tenant and m.user_id=(select auth.uid()) and m.role in ('owner','admin') and a.approval='approved' and (select sellerpiece_r325_20261026_private.active_seller_session())) then raise exception 'Workspace access denied';end if;
  perform 1 from sellerpiece_r325_20261026.automation_v3_control where tenant_id=tenant and active for update;
  if not found then continue;end if;
  insert into sellerpiece_r325_20261026.automation_v3_listings as target(tenant_id,product_id,version)
  select tenant,n.id,1 from new_rows n join old_rows o on o.tenant_id=n.tenant_id and o.id=n.id where n.tenant_id=tenant
  and not exists(select 1 from sellerpiece_r325_20261026_private.automation_v325_moved_products m where m.transaction_id=pg_current_xact_id() and m.depth=pg_trigger_depth() and m.tenant_id=n.tenant_id and m.product_id=n.id) order by n.id
  on conflict(tenant_id,product_id) do update set version=target.version+1;
 end loop;
 delete from sellerpiece_r325_20261026_private.automation_v325_moved_products where transaction_id=pg_current_xact_id() and depth=pg_trigger_depth();
 return null;
end $$;
revoke all on function sellerpiece_r325_20261026_private.automation_v325_product_update() from public,anon,authenticated;
grant execute on function sellerpiece_r325_20261026_private.automation_v325_product_update() to service_role;
drop trigger automation_v3_product_input on sellerpiece_r325_20261026.products;
create trigger automation_v3_product_input after insert or delete on sellerpiece_r325_20261026.products for each row execute function sellerpiece_r325_20261026_private.automation_v3_invalidate();
create trigger automation_v325_product_capture after update on sellerpiece_r325_20261026.products for each row
when(old.tenant_id is distinct from new.tenant_id or old.id is distinct from new.id) execute function sellerpiece_r325_20261026_private.automation_v325_capture_product_move();
create trigger automation_v325_product_move after update on sellerpiece_r325_20261026.products for each row
when(old.tenant_id is distinct from new.tenant_id or old.id is distinct from new.id) execute function sellerpiece_r325_20261026_private.automation_v3_invalidate();
create trigger automation_v325_product_update after update on sellerpiece_r325_20261026.products referencing old table as old_rows new table as new_rows
for each statement execute function sellerpiece_r325_20261026_private.automation_v325_product_update();
commit;

begin;
create table sellerpiece_r325_20261026_private.qualification_results(id text primary key,data jsonb not null);
alter table sellerpiece_r325_20261026_private.qualification_results enable row level security;
revoke all on sellerpiece_r325_20261026_private.qualification_results from public,anon,authenticated;
grant select,insert,update on sellerpiece_r325_20261026_private.qualification_results to service_role;
create function sellerpiece_r325_20261026_private.measure_read(p_tenant uuid,p_actor uuid,p_kind text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare started timestamptz:=clock_timestamp();body jsonb;
begin
 if p_kind='bootstrap' then body:=sellerpiece_r325_20261026.automation_v3_bootstrap(p_tenant,p_actor);
 elsif p_kind='details' then body:=sellerpiece_r325_20261026.automation_v3_details(p_tenant,p_actor,array['audit-0']);
 else body:=sellerpiece_r325_20261026.automation_v3_page(p_tenant,p_actor,'observations',null,50,'audit-0');end if;
 return jsonb_build_object('serverMs',extract(epoch from clock_timestamp()-started)*1000,'jsonbTextBytes',octet_length(body::text));
end $$;
revoke all on function sellerpiece_r325_20261026_private.measure_read(uuid,uuid,text) from public,anon,authenticated;
grant execute on function sellerpiece_r325_20261026_private.measure_read(uuid,uuid,text) to service_role;
commit;