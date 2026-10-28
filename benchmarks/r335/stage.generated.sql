create schema sellerpiece_r335_20261027;
grant usage on schema sellerpiece_r335_20261027 to authenticated,service_role;
alter default privileges in schema sellerpiece_r335_20261027 grant all on tables to service_role;
alter default privileges in schema sellerpiece_r335_20261027 grant all on sequences to service_role;
-- Source 20261013082405_ledgerboard_initial.sql
begin;
create schema if not exists sellerpiece_r335_20261027_private;
revoke all on schema sellerpiece_r335_20261027_private from public, anon, authenticated;
grant usage on schema sellerpiece_r335_20261027_private to service_role;

create table sellerpiece_r335_20261027.tenants (
 id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 1 and 100), created_at timestamptz not null default now()
);
create table sellerpiece_r335_20261027.memberships (
 tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null check(role in ('owner','admin','viewer')),
 primary key(tenant_id,user_id)
);
create index memberships_by_user on sellerpiece_r335_20261027.memberships(user_id,tenant_id);
alter table sellerpiece_r335_20261027.tenants enable row level security;
alter table sellerpiece_r335_20261027.memberships enable row level security;
create policy own_memberships on sellerpiece_r335_20261027.memberships for select to authenticated using(user_id=(select auth.uid()));
create policy member_tenants on sellerpiece_r335_20261027.tenants for select to authenticated using(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=id and m.user_id=(select auth.uid())));
grant select on sellerpiece_r335_20261027.tenants,sellerpiece_r335_20261027.memberships to authenticated;
grant all on sellerpiece_r335_20261027.tenants,sellerpiece_r335_20261027.memberships to service_role;

create table sellerpiece_r335_20261027.products (
 tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,
 id text not null, marketplace text not null, currency text not null check(currency in ('INR','USD')),
 data jsonb not null, updated_at timestamptz not null default now(), primary key(tenant_id,id)
);
create table sellerpiece_r335_20261027.orders (
 tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,
 id text not null, marketplace text not null, currency text not null check(currency in ('INR','USD')),
 order_date date not null, data jsonb not null, updated_at timestamptz not null default now(), primary key(tenant_id,marketplace,id)
);
create index orders_by_period on sellerpiece_r335_20261027.orders(tenant_id,order_date);
create table sellerpiece_r335_20261027.financial_events (
 tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,
 id text not null, marketplace text not null, currency text not null check(currency in ('INR','USD')),
 source text not null, component_key text not null,
 kind text not null check(kind in ('sale','discount','refund','fees','cogs','advertising','shipping','tax','expense','reimbursement')),
 amount bigint not null check(amount between -9007199254740991 and 9007199254740991), event_date date not null,
 status text not null check(status in ('estimated','actual')), data jsonb not null,
 primary key(tenant_id,marketplace,source,id), created_at timestamptz not null default now()
);
create index events_by_period on sellerpiece_r335_20261027.financial_events(tenant_id,currency,event_date);
create index events_by_component on sellerpiece_r335_20261027.financial_events(tenant_id,marketplace,component_key,status);
create table sellerpiece_r335_20261027.expenses (tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,id text not null,data jsonb not null,primary key(tenant_id,id));
create table sellerpiece_r335_20261027.campaigns (tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,id text not null,data jsonb not null,primary key(tenant_id,id));
create table sellerpiece_r335_20261027.purchase_orders (tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,id text not null,data jsonb not null,primary key(tenant_id,id));
create table sellerpiece_r335_20261027.preferences (tenant_id uuid primary key references sellerpiece_r335_20261027.tenants(id) on delete cascade,data jsonb not null default '{}');
create table sellerpiece_r335_20261027.dismissed_alerts (tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,id text not null,primary key(tenant_id,id));
create table sellerpiece_r335_20261027.cost_history (tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),product_id text not null,effective_date date not null,unit_cost bigint not null check(unit_cost>=0),currency text not null,unique(tenant_id,product_id,effective_date),foreign key(tenant_id,product_id) references sellerpiece_r335_20261027.products(tenant_id,id));
create table sellerpiece_r335_20261027.inventory_snapshots (tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,id text not null,observed_at timestamptz not null,data jsonb not null,primary key(tenant_id,id));
create table sellerpiece_r335_20261027.sync_jobs (tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),provider text not null,status text not null check(status in ('queued','running','succeeded','failed')),started_at timestamptz,finished_at timestamptz,checkpoint jsonb,error_code text,created_at timestamptz not null default now());
create index sync_jobs_by_tenant on sellerpiece_r335_20261027.sync_jobs(tenant_id,created_at desc);
create unique index one_running_job on sellerpiece_r335_20261027.sync_jobs(tenant_id,provider) where status in ('queued','running');
create table sellerpiece_r335_20261027.raw_imports (tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,provider text not null,id text not null,imported_at timestamptz not null default now(),data jsonb not null,primary key(tenant_id,provider,id));
create table sellerpiece_r335_20261027.reconciliations (tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),currency text not null,period_start date not null,period_end date not null,expected_amount bigint not null,observed_amount bigint not null,status text not null check(status in ('unmatched','matched','review')),created_at timestamptz not null default now());
create table sellerpiece_r335_20261027.audit_logs (tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),actor_id uuid references auth.users(id),action text not null,entity text not null,created_at timestamptz not null default now());

do $$ declare table_name text; writable boolean; begin
 foreach table_name in array array['products','orders','financial_events','expenses','campaigns','purchase_orders','preferences','dismissed_alerts','cost_history','inventory_snapshots','sync_jobs','raw_imports','reconciliations','audit_logs'] loop
  execute format('alter table sellerpiece_r335_20261027.%I enable row level security',table_name);
  execute format('create policy tenant_read on sellerpiece_r335_20261027.%I for select to authenticated using(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',table_name,table_name);
  execute format('grant select on sellerpiece_r335_20261027.%I to authenticated',table_name);
  writable:=table_name=any(array['products','expenses','purchase_orders','preferences','dismissed_alerts']);
  if writable then
   execute format('create policy tenant_insert on sellerpiece_r335_20261027.%I for insert to authenticated with check(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin'')))',table_name,table_name);
   execute format('create policy tenant_update on sellerpiece_r335_20261027.%I for update to authenticated using(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin''))) with check(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin'')))',table_name,table_name,table_name);
   execute format('create policy tenant_delete on sellerpiece_r335_20261027.%I for delete to authenticated using(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin'')))',table_name,table_name);
   execute format('grant insert,update,delete on sellerpiece_r335_20261027.%I to authenticated',table_name);
  end if;
  execute format('grant all on sellerpiece_r335_20261027.%I to service_role',table_name);
 end loop;
end $$;

create table sellerpiece_r335_20261027_private.credentials (tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,provider text not null check(provider in ('sp','ads')),encrypted_token text not null,seller_id text,region text not null,marketplace text not null,updated_at timestamptz not null default now(),primary key(tenant_id,provider));
create table sellerpiece_r335_20261027_private.oauth_states (state_hash text primary key,tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,user_id uuid not null references auth.users(id),provider text not null,expires_at timestamptz not null,region text not null,marketplace text not null);
alter table sellerpiece_r335_20261027_private.credentials enable row level security;
alter table sellerpiece_r335_20261027_private.oauth_states enable row level security;
grant all on sellerpiece_r335_20261027_private.credentials,sellerpiece_r335_20261027_private.oauth_states to service_role;

-- RPC functions are invoker-scoped and executable only by the server service role.
create function sellerpiece_r335_20261027.store_oauth_state(p_hash text,p_tenant uuid,p_user uuid,p_provider text,p_region text,p_marketplace text) returns void language sql security invoker set search_path='' as $$insert into sellerpiece_r335_20261027_private.oauth_states values(p_hash,p_tenant,p_user,p_provider,now()+interval '10 minutes',p_region,p_marketplace)$$;
create function sellerpiece_r335_20261027.consume_oauth_state(p_hash text) returns setof sellerpiece_r335_20261027_private.oauth_states language sql security invoker set search_path='' as $$delete from sellerpiece_r335_20261027_private.oauth_states where state_hash=p_hash and expires_at>now() returning *$$;
create function sellerpiece_r335_20261027.store_credential(p_tenant uuid,p_provider text,p_token text,p_seller text,p_region text,p_marketplace text) returns void language sql security invoker set search_path='' as $$insert into sellerpiece_r335_20261027_private.credentials values(p_tenant,p_provider,p_token,p_seller,p_region,p_marketplace,now()) on conflict(tenant_id,provider) do update set encrypted_token=excluded.encrypted_token,seller_id=excluded.seller_id,region=excluded.region,marketplace=excluded.marketplace,updated_at=now()$$;
create function sellerpiece_r335_20261027.read_credential(p_tenant uuid,p_provider text) returns setof sellerpiece_r335_20261027_private.credentials language sql security invoker set search_path='' as $$select * from sellerpiece_r335_20261027_private.credentials where tenant_id=p_tenant and provider=p_provider$$;
revoke execute on function sellerpiece_r335_20261027.store_oauth_state(text,uuid,uuid,text,text,text),sellerpiece_r335_20261027.consume_oauth_state(text),sellerpiece_r335_20261027.store_credential(uuid,text,text,text,text,text),sellerpiece_r335_20261027.read_credential(uuid,text) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.store_oauth_state(text,uuid,uuid,text,text,text),sellerpiece_r335_20261027.consume_oauth_state(text),sellerpiece_r335_20261027.store_credential(uuid,text,text,text,text,text),sellerpiece_r335_20261027.read_credential(uuid,text) to service_role;

-- Inventory receipt is an atomic row-locked transaction, subject to caller RLS.
create function sellerpiece_r335_20261027.transition_purchase_order(p_tenant uuid,p_id text,p_status text) returns void language plpgsql security invoker set search_path='' as $$
declare po jsonb; product jsonb; current_status text; quantity int;
begin
 if p_status not in ('Ordered','Received') then raise exception 'Invalid status'; end if;
 select data into po from sellerpiece_r335_20261027.purchase_orders where tenant_id=p_tenant and id=p_id for update;
 if po is null then raise exception 'Purchase order unavailable'; end if;
 current_status:=po->>'status';quantity:=(po->>'quantity')::int;
 if current_status=p_status then return; end if;
 if current_status='Received' then raise exception 'Receipt is final'; end if;
 select data into product from sellerpiece_r335_20261027.products where tenant_id=p_tenant and id=po->>'productId' for update;
 if product is null then raise exception 'Product unavailable'; end if;
 if p_status='Ordered' then product:=jsonb_set(product,'{inbound}',to_jsonb(coalesce((product->>'inbound')::int,0)+quantity));
 else
  product:=jsonb_set(product,'{stock}',to_jsonb(coalesce((product->>'stock')::int,0)+quantity));
  if current_status='Ordered' then product:=jsonb_set(product,'{inbound}',to_jsonb(greatest(0,coalesce((product->>'inbound')::int,0)-quantity)));end if;
 end if;
 update sellerpiece_r335_20261027.products set data=product,updated_at=now() where tenant_id=p_tenant and id=po->>'productId';
 update sellerpiece_r335_20261027.purchase_orders set data=jsonb_set(po,'{status}',to_jsonb(p_status)) where tenant_id=p_tenant and id=p_id;
end $$;
revoke execute on function sellerpiece_r335_20261027.transition_purchase_order(uuid,text,text) from public,anon;
grant execute on function sellerpiece_r335_20261027.transition_purchase_order(uuid,text,text) to authenticated,service_role;
create function sellerpiece_r335_20261027.store_product_configuration(p_tenant uuid,p_id text,p_patch jsonb,p_effective date,p_actor uuid) returns void language plpgsql security invoker set search_path='' as $$
declare product_currency text;
begin
 update sellerpiece_r335_20261027.products set data=data||p_patch,updated_at=now() where tenant_id=p_tenant and id=p_id returning currency into product_currency;
 if not found then raise exception 'Product unavailable';end if;
 if p_patch ? 'cost' then
  insert into sellerpiece_r335_20261027.cost_history(tenant_id,product_id,effective_date,unit_cost,currency) values(p_tenant,p_id,p_effective,(p_patch->>'cost')::bigint,product_currency)
  on conflict(tenant_id,product_id,effective_date) do update set unit_cost=excluded.unit_cost;
 end if;
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'product_updated',p_id);
end $$;
revoke execute on function sellerpiece_r335_20261027.store_product_configuration(uuid,text,jsonb,date,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.store_product_configuration(uuid,text,jsonb,date,uuid) to service_role;
commit;

-- Source 20261013093530_cashflow_settlements.sql
begin;
create table sellerpiece_r335_20261027.cash_entries (
 tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,
 id text not null, data jsonb not null,
 primary key(tenant_id,id),
 check((data->>'amount')::bigint between 0 and 100000000000),
 check(data->>'currency' in ('INR','USD')),
 check(data->>'direction' in ('In','Out'))
);
create unique index one_cash_receipt on sellerpiece_r335_20261027.cash_entries(tenant_id,(data->>'settlementId')) where data ? 'settlementId';
create index cash_by_date on sellerpiece_r335_20261027.cash_entries(tenant_id,(data->>'date'));
create table sellerpiece_r335_20261027.settlements (
 tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,
 id text not null, reference text not null, marketplace text not null, data jsonb not null,
 primary key(tenant_id,id), unique(tenant_id,marketplace,reference),
 check((data->>'expectedAmount')::bigint between -100000000000 and 100000000000),
 check(data->>'status' in ('Pending','Received')),
 check(data->>'currency' in ('INR','USD'))
);
do $$ declare t text; begin
 foreach t in array array['cash_entries','settlements'] loop
  execute format('alter table sellerpiece_r335_20261027.%I enable row level security',t);
  execute format('create policy tenant_read on sellerpiece_r335_20261027.%I for select to authenticated using(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',t,t);
  execute format('grant select on sellerpiece_r335_20261027.%I to authenticated',t);
  execute format('grant all on sellerpiece_r335_20261027.%I to service_role',t);
 end loop;
end $$;
-- Receipt records cannot be rewritten or removed. Corrections are separate cash adjustments.
create function sellerpiece_r335_20261027_private.protect_cash_receipt() returns trigger language plpgsql set search_path='' as $$
begin
 if old.data ? 'settlementId' then raise exception 'Settlement receipt is final'; end if;
 if old.data->>'deleted'='true' then raise exception 'Removed cash request is final'; end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;
create trigger protect_cash_receipt before update or delete on sellerpiece_r335_20261027.cash_entries for each row execute function sellerpiece_r335_20261027_private.protect_cash_receipt();
create function sellerpiece_r335_20261027_private.protect_received_settlement() returns trigger language plpgsql set search_path='' as $$
begin
 if old.data->>'status'='Received' then raise exception 'Received settlement is final'; end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;
create trigger protect_received_settlement before update or delete on sellerpiece_r335_20261027.settlements for each row execute function sellerpiece_r335_20261027_private.protect_received_settlement();
create function sellerpiece_r335_20261027.receive_settlement(p_tenant uuid,p_id text,p_date date,p_amount bigint,p_actor uuid) returns void language plpgsql security invoker set search_path='' as $$
declare s jsonb;
begin
 if not exists(select 1 from sellerpiece_r335_20261027.memberships where tenant_id=p_tenant and user_id=p_actor and role in ('owner','admin')) then raise exception 'Writer access required'; end if;
 if p_amount not between -100000000000 and 100000000000 then raise exception 'Invalid receipt amount'; end if;
 select data into s from sellerpiece_r335_20261027.settlements where tenant_id=p_tenant and id=p_id for update;
 if s is null then raise exception 'Settlement unavailable'; end if;
 if s->>'status'='Received' then
  if (s->>'receivedAmount')::bigint=p_amount and (s->>'receivedDate')::date=p_date then return; end if;
  raise exception 'Receipt already recorded with different values';
 end if;
 insert into sellerpiece_r335_20261027.cash_entries(tenant_id,id,data) values(p_tenant,'settlement:'||p_id,jsonb_build_object('id','settlement:'||p_id,'settlementId',p_id,'name',s->>'reference','date',p_date,'amount',abs(p_amount),'direction',case when p_amount<0 then 'Out' else 'In' end,'category','Amazon payout','currency',s->>'currency','marketplace',s->>'marketplace'));
 update sellerpiece_r335_20261027.settlements set data=s||jsonb_build_object('status','Received','receivedDate',p_date,'receivedAmount',p_amount) where tenant_id=p_tenant and id=p_id;
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'settlement_received',p_id);
end $$;
revoke execute on function sellerpiece_r335_20261027.receive_settlement(uuid,text,date,bigint,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.receive_settlement(uuid,text,date,bigint,uuid) to service_role;
commit;

-- Source 20261013094409_saved_reports.sql
begin;
create table sellerpiece_r335_20261027.saved_reports (
 tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,
 id text not null, data jsonb not null, primary key(tenant_id,id)
);
alter table sellerpiece_r335_20261027.saved_reports enable row level security;
create policy tenant_read on sellerpiece_r335_20261027.saved_reports for select to authenticated using(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=saved_reports.tenant_id and m.user_id=(select auth.uid())));
create policy tenant_write on sellerpiece_r335_20261027.saved_reports for all to authenticated using(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=saved_reports.tenant_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin'))) with check(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=saved_reports.tenant_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin')));
grant select,insert,update,delete on sellerpiece_r335_20261027.saved_reports to authenticated;
grant all on sellerpiece_r335_20261027.saved_reports to service_role;
commit;

-- Source 20261013102307_repricer_ppc_automation.sql
begin;
create table sellerpiece_r335_20261027.automation_state(tenant_id uuid primary key references sellerpiece_r335_20261027.tenants(id) on delete cascade,revision bigint not null default 0,data jsonb not null,updated_at timestamptz not null default now());
alter table sellerpiece_r335_20261027.automation_state enable row level security;
create policy tenant_read on sellerpiece_r335_20261027.automation_state for select to authenticated using(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=automation_state.tenant_id and m.user_id=(select auth.uid())));
grant select on sellerpiece_r335_20261027.automation_state to authenticated; grant all on sellerpiece_r335_20261027.automation_state to service_role;
do $$ declare t text; begin
 foreach t in array array['repricing_rules','repricing_assignments','competitor_observations','repricing_events','price_history','advertising_accounts','managed_campaigns','ad_groups','ad_keywords','ad_targets','search_term_performance','ppc_automation_rules','automation_execution_logs','seller_approvals'] loop
  execute format('create table sellerpiece_r335_20261027.%I(tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,id text not null,data jsonb not null,created_at timestamptz not null default now(),primary key(tenant_id,id))',t);
  execute format('alter table sellerpiece_r335_20261027.%I enable row level security',t);
  execute format('create policy tenant_read on sellerpiece_r335_20261027.%I for select to authenticated using(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',t,t);
  execute format('grant select on sellerpiece_r335_20261027.%I to authenticated',t); execute format('grant all on sellerpiece_r335_20261027.%I to service_role',t);
 end loop;
end $$;
create index repricing_events_by_time on sellerpiece_r335_20261027.repricing_events(tenant_id,created_at desc);
create index automation_logs_by_time on sellerpiece_r335_20261027.automation_execution_logs(tenant_id,created_at desc);
create function sellerpiece_r335_20261027.save_automation_state(p_tenant uuid,p_expected bigint,p_state jsonb,p_actor uuid) returns void language plpgsql security invoker set search_path='' as $$
declare actual bigint; t text; key_name text; record jsonb; record_id text; append_only boolean;
begin
 if not exists(select 1 from sellerpiece_r335_20261027.memberships where tenant_id=p_tenant and user_id=p_actor and role in ('owner','admin')) then raise exception 'Writer access required'; end if;
 insert into sellerpiece_r335_20261027.automation_state(tenant_id,revision,data) values(p_tenant,0,'{}') on conflict do nothing;
 select revision into actual from sellerpiece_r335_20261027.automation_state where tenant_id=p_tenant for update;
 if actual<>p_expected or (p_state->>'revision')::bigint<>p_expected+1 then raise exception 'Automation changed; retry from current state'; end if;
 update sellerpiece_r335_20261027.automation_state set revision=p_expected+1,data=p_state,updated_at=now() where tenant_id=p_tenant;
 for t,key_name in select * from (values ('repricing_rules','rules'),('repricing_assignments','assignments'),('competitor_observations','observations'),('managed_campaigns','campaigns'),('ad_groups','adGroups'),('ad_targets','targets'),('search_term_performance','searchTerms'),('ppc_automation_rules','ppcRules'),('automation_execution_logs','executions'),('seller_approvals','approvals')) as mapping(t,k) loop
  append_only:=t in ('competitor_observations','automation_execution_logs','seller_approvals');
  for record in select value from jsonb_array_elements(coalesce(p_state->key_name,'[]')) loop
   record_id:=case when t='repricing_assignments' then record->>'productId' else record->>'id' end;
   if append_only then execute format('insert into sellerpiece_r335_20261027.%I(tenant_id,id,data) values($1,$2,$3) on conflict do nothing',t) using p_tenant,record_id,record;
   else execute format('insert into sellerpiece_r335_20261027.%I(tenant_id,id,data) values($1,$2,$3) on conflict(tenant_id,id) do update set data=excluded.data',t) using p_tenant,record_id,record; end if;
   if t='ad_targets' and record->>'kind' in ('Keyword','Negative keyword') then insert into sellerpiece_r335_20261027.ad_keywords(tenant_id,id,data) values(p_tenant,record_id,record) on conflict(tenant_id,id) do update set data=excluded.data; end if;
   if t='automation_execution_logs' and record->>'module'='repricer' then
    insert into sellerpiece_r335_20261027.repricing_events(tenant_id,id,data) values(p_tenant,record_id,record) on conflict do nothing;
    if record->>'action'='price' and record->>'status'='Applied (simulation)' then insert into sellerpiece_r335_20261027.price_history(tenant_id,id,data) values(p_tenant,record_id,record) on conflict do nothing; end if;
   end if;
  end loop;
 end loop;
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_state_saved',(p_expected+1)::text);
end $$;
revoke execute on function sellerpiece_r335_20261027.save_automation_state(uuid,bigint,jsonb,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.save_automation_state(uuid,bigint,jsonb,uuid) to service_role;
commit;

-- Source 20261014073241_repricer_profile_projection.sql
begin;
-- Preserve historical events while keeping the editable profile projection in
-- sync with the canonical, writer-authorized automation state transaction.
create function sellerpiece_r335_20261027.prune_removed_repricing_profiles() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  delete from sellerpiece_r335_20261027.repricing_rules r where r.tenant_id=new.tenant_id
    and not exists(select 1 from jsonb_array_elements(coalesce(new.data->'rules','[]'::jsonb)) x where x->>'id'=r.id);
  return new;
end $$;
create trigger prune_removed_repricing_profiles after update of data on sellerpiece_r335_20261027.automation_state
for each row execute function sellerpiece_r335_20261027.prune_removed_repricing_profiles();
revoke execute on function sellerpiece_r335_20261027.prune_removed_repricing_profiles() from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.prune_removed_repricing_profiles() to service_role;
commit;

-- Source 20261014095426_saas_accounts_onboarding.sql
begin;
-- Checking the managed session row revokes access immediately after logout,
-- even while the already-issued JWT is still within its expiry window.
create function sellerpiece_r335_20261027_private.active_seller_session() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.sessions s where s.user_id=(select auth.uid()) and s.id=case when (select auth.jwt()->>'session_id') ~ '^[a-fA-F0-9-]{36}$' then (select auth.jwt()->>'session_id')::uuid else null end)
$$;
revoke all on function sellerpiece_r335_20261027_private.active_seller_session() from public,anon;
grant usage on schema sellerpiece_r335_20261027_private to authenticated;
grant execute on function sellerpiece_r335_20261027_private.active_seller_session() to authenticated;
create table sellerpiece_r335_20261027.account_profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 full_name text not null default 'Seller' check(length(full_name) between 1 and 100),
 approval text not null default 'pending' check(approval in ('pending','approved','suspended')),
 default_workspace uuid references sellerpiece_r335_20261027.tenants(id) on delete set null,
 onboarding_completed boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table sellerpiece_r335_20261027.account_profiles enable row level security;
create policy own_profile on sellerpiece_r335_20261027.account_profiles for select to authenticated using(user_id=(select auth.uid()) and (select sellerpiece_r335_20261027_private.active_seller_session()));
grant select on sellerpiece_r335_20261027.account_profiles to authenticated;
grant all on sellerpiece_r335_20261027.account_profiles to service_role;
alter table sellerpiece_r335_20261027.tenants add column owner_id uuid references auth.users(id) on delete cascade;
alter table sellerpiece_r335_20261027.tenants add column updated_at timestamptz not null default now();
create index tenants_owner on sellerpiece_r335_20261027.tenants(owner_id);

-- A pending/suspended account cannot use even a previously issued JWT to read
-- or mutate tenant data. Existing tenant policies query these memberships.
drop policy own_memberships on sellerpiece_r335_20261027.memberships;
create policy own_memberships on sellerpiece_r335_20261027.memberships for select to authenticated
 using(user_id=(select auth.uid()) and (select sellerpiece_r335_20261027_private.active_seller_session()) and exists(select 1 from sellerpiece_r335_20261027.account_profiles a where a.user_id=(select auth.uid()) and a.approval='approved'));

-- Internal Auth trigger only: NEW is created by Supabase Auth, not a client
-- table mutation. No direct API execution privilege is granted. Metadata is
-- display-only; it never sets approval, role or tenant ownership.
create function sellerpiece_r335_20261027_private.bootstrap_seller(p_user uuid,p_name text) returns uuid
 language plpgsql security invoker set search_path='' as $$
declare workspace_id uuid;
begin
 perform 1 from auth.users where id=p_user for update;
 if not found then raise exception 'Account unavailable'; end if;
 select default_workspace into workspace_id from sellerpiece_r335_20261027.account_profiles where user_id=p_user;
 if found then return workspace_id; end if;
 insert into sellerpiece_r335_20261027.tenants(name,owner_id) values('Seller workspace',p_user) returning id into workspace_id;
 insert into sellerpiece_r335_20261027.memberships(tenant_id,user_id,role) values(workspace_id,p_user,'owner');
 insert into sellerpiece_r335_20261027.preferences(tenant_id,data) values(workspace_id,'{"businessName":"Seller workspace","timezone":"Asia/Calcutta","lowStockDays":30,"currency":"INR","country":"IN"}');
 insert into sellerpiece_r335_20261027.account_profiles(user_id,full_name,default_workspace) values(p_user,left(coalesce(nullif(trim(p_name),''),'Seller'),100),workspace_id);
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(workspace_id,p_user,'account_provisioned','workspace');
 return workspace_id;
end $$;
revoke all on function sellerpiece_r335_20261027_private.bootstrap_seller(uuid,text) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027_private.bootstrap_seller(uuid,text) to service_role;
create function sellerpiece_r335_20261027_private.on_seller_signup() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform sellerpiece_r335_20261027_private.bootstrap_seller(new.id,coalesce(to_jsonb(new)->'raw_user_meta_data'->>'full_name','Seller'));
 return new;
end $$;
revoke all on function sellerpiece_r335_20261027_private.on_seller_signup() from public,anon,authenticated,service_role;


create function sellerpiece_r335_20261027.ensure_seller_account(p_user uuid,p_name text) returns uuid language sql security invoker set search_path='' as $$select sellerpiece_r335_20261027_private.bootstrap_seller(p_user,p_name)$$;
revoke all on function sellerpiece_r335_20261027.ensure_seller_account(uuid,text) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.ensure_seller_account(uuid,text) to service_role;
create function sellerpiece_r335_20261027.complete_onboarding(p_user uuid,p_tenant uuid,p_name text,p_preferences jsonb) returns void
language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from sellerpiece_r335_20261027.account_profiles where user_id=p_user and approval='approved')
 or not exists(select 1 from sellerpiece_r335_20261027.memberships where tenant_id=p_tenant and user_id=p_user and role in ('owner','admin')) then raise exception 'Workspace access denied'; end if;
 if length(trim(p_name)) not between 1 and 100 or p_preferences->>'currency' not in ('INR','USD') or p_preferences->>'timezone' not in ('Asia/Calcutta','UTC','America/New_York') then raise exception 'Invalid workspace settings'; end if;
 update sellerpiece_r335_20261027.tenants set name=trim(p_name),updated_at=now() where id=p_tenant;
 insert into sellerpiece_r335_20261027.preferences(tenant_id,data) values(p_tenant,p_preferences) on conflict(tenant_id) do update set data=preferences.data||excluded.data;
 update sellerpiece_r335_20261027.account_profiles set onboarding_completed=true,updated_at=now() where user_id=p_user;
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_user,'onboarding_completed','workspace');
end $$;
revoke all on function sellerpiece_r335_20261027.complete_onboarding(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.complete_onboarding(uuid,uuid,text,jsonb) to service_role;

-- Relational additions reuse the canonical product/order/automation contracts.
create table sellerpiece_r335_20261027.order_items(tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,id text not null,order_id text not null,marketplace text not null,product_id text not null,units integer not null check(units>0),data jsonb not null,primary key(tenant_id,id),foreign key(tenant_id,marketplace,order_id) references sellerpiece_r335_20261027.orders(tenant_id,marketplace,id),foreign key(tenant_id,product_id) references sellerpiece_r335_20261027.products(tenant_id,id));
create index order_items_by_order on sellerpiece_r335_20261027.order_items(tenant_id,marketplace,order_id);
create table sellerpiece_r335_20261027.product_variations(tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,id text not null,product_id text not null,data jsonb not null,primary key(tenant_id,id),foreign key(tenant_id,product_id) references sellerpiece_r335_20261027.products(tenant_id,id));
create table sellerpiece_r335_20261027.inventory_movements(tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),product_id text not null,quantity integer not null check(quantity<>0),occurred_at timestamptz not null default now(),source text not null,data jsonb not null default '{}',foreign key(tenant_id,product_id) references sellerpiece_r335_20261027.products(tenant_id,id));
create index inventory_movements_period on sellerpiece_r335_20261027.inventory_movements(tenant_id,occurred_at desc);
create table sellerpiece_r335_20261027.notifications(tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),kind text not null,data jsonb not null,read_at timestamptz,created_at timestamptz not null default now());
create index notifications_by_workspace on sellerpiece_r335_20261027.notifications(tenant_id,created_at desc);
create table sellerpiece_r335_20261027.report_exports(tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),actor_id uuid not null references auth.users(id),kind text not null,status text not null check(status in ('requested','downloaded','failed')),filter jsonb not null,created_at timestamptz not null default now());
create index report_exports_by_workspace on sellerpiece_r335_20261027.report_exports(tenant_id,created_at desc);
do $$declare t text;begin
 foreach t in array array['order_items','product_variations','inventory_movements','notifications','report_exports'] loop
  execute format('alter table sellerpiece_r335_20261027.%I enable row level security',t);
  execute format('create policy tenant_read on sellerpiece_r335_20261027.%I for select to authenticated using(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',t,t);
  execute format('grant select on sellerpiece_r335_20261027.%I to authenticated',t);
  execute format('grant all on sellerpiece_r335_20261027.%I to service_role',t);
 end loop;
end $$;
-- Cloud default table privileges must not silently permit client mutations.
revoke all on all tables in schema sellerpiece_r335_20261027 from anon,authenticated;
grant select on all tables in schema sellerpiece_r335_20261027 to authenticated;
grant insert,update,delete on sellerpiece_r335_20261027.products,sellerpiece_r335_20261027.expenses,sellerpiece_r335_20261027.purchase_orders,sellerpiece_r335_20261027.preferences,sellerpiece_r335_20261027.dismissed_alerts,sellerpiece_r335_20261027.saved_reports to authenticated;
commit;

-- Source 20261014135833_saas_data_access.sql
begin;
create index events_tenant_period on sellerpiece_r335_20261027.financial_events(tenant_id,event_date);
create index costs_by_product_period on sellerpiece_r335_20261027.cost_history(tenant_id,product_id,effective_date desc);
create function sellerpiece_r335_20261027.import_seller_records(p_actor uuid,p_tenant uuid,p_records jsonb) returns void language plpgsql security invoker set search_path='' as $$
declare r jsonb;
begin
 if not exists(select 1 from sellerpiece_r335_20261027.memberships m join sellerpiece_r335_20261027.account_profiles a on a.user_id=m.user_id where m.user_id=p_actor and m.tenant_id=p_tenant and m.role in ('owner','admin') and a.approval='approved') then raise exception 'Workspace access denied'; end if;
 if jsonb_array_length(coalesce(p_records->'products','[]'))+jsonb_array_length(coalesce(p_records->'orders','[]'))+jsonb_array_length(coalesce(p_records->'events','[]'))+jsonb_array_length(coalesce(p_records->'campaigns','[]'))>1000 then raise exception 'Import exceeds batch limit'; end if;
 for r in select value from jsonb_array_elements(coalesce(p_records->'products','[]')) loop
  insert into sellerpiece_r335_20261027.products(tenant_id,id,marketplace,currency,data) values(p_tenant,r->>'id',r->>'marketplace',r->>'currency',r) on conflict(tenant_id,id) do update set data=excluded.data,marketplace=excluded.marketplace,currency=excluded.currency,updated_at=now();
  insert into sellerpiece_r335_20261027.cost_history(tenant_id,product_id,effective_date,unit_cost,currency) values(p_tenant,r->>'id','1970-01-01',(r->>'cost')::bigint,r->>'currency') on conflict(tenant_id,product_id,effective_date) do update set unit_cost=excluded.unit_cost,currency=excluded.currency;
 end loop;
 for r in select value from jsonb_array_elements(coalesce(p_records->'orders','[]')) loop
  if not exists(select 1 from sellerpiece_r335_20261027.products where tenant_id=p_tenant and id=r->>'productId' and marketplace=r->>'marketplace' and currency=r->>'currency') then raise exception 'Order product unavailable in workspace marketplace'; end if;
  insert into sellerpiece_r335_20261027.orders(tenant_id,id,marketplace,currency,order_date,data) values(p_tenant,r->>'id',r->>'marketplace',r->>'currency',(r->>'date')::date,r) on conflict(tenant_id,marketplace,id) do update set data=excluded.data,order_date=excluded.order_date,updated_at=now();
 end loop;
 for r in select value from jsonb_array_elements(coalesce(p_records->'events','[]')) loop
  if r ? 'productId' and not exists(select 1 from sellerpiece_r335_20261027.products where tenant_id=p_tenant and id=r->>'productId' and marketplace=r->>'marketplace' and currency=r->>'currency') then raise exception 'Event product unavailable in workspace marketplace'; end if;
  r:=r||jsonb_build_object('tenantId',p_tenant,'source','manual');
  insert into sellerpiece_r335_20261027.financial_events(tenant_id,id,marketplace,currency,source,component_key,kind,amount,event_date,status,data) values(p_tenant,r->>'id',r->>'marketplace',r->>'currency','manual',r->>'componentKey',r->>'kind',(r->>'amount')::bigint,(r->>'date')::date,r->>'status',r) on conflict(tenant_id,marketplace,source,id) do update set data=excluded.data,amount=excluded.amount,event_date=excluded.event_date,status=excluded.status;
 end loop;
 for r in select value from jsonb_array_elements(coalesce(p_records->'campaigns','[]')) loop
  if not exists(select 1 from sellerpiece_r335_20261027.products where tenant_id=p_tenant and id=r->>'productId' and marketplace=r->>'marketplace' and currency=r->>'currency') then raise exception 'Campaign product unavailable'; end if;
  insert into sellerpiece_r335_20261027.campaigns(tenant_id,id,data) values(p_tenant,r->>'id',r) on conflict(tenant_id,id) do update set data=excluded.data;
 end loop;
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'manual_records_imported','products_orders_finance_campaigns');
end $$;
revoke all on function sellerpiece_r335_20261027.import_seller_records(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.import_seller_records(uuid,uuid,jsonb) to service_role;
commit;

-- Source 20261014140942_account_retirement_integrity.sql
begin;
-- Keep audit history meaningful while permitting supported Auth account deletion.
alter table sellerpiece_r335_20261027.audit_logs drop constraint audit_logs_actor_id_fkey;
alter table sellerpiece_r335_20261027.audit_logs add constraint audit_logs_actor_id_fkey foreign key(actor_id) references auth.users(id) on delete set null;
alter table sellerpiece_r335_20261027.report_exports alter column actor_id drop not null;
alter table sellerpiece_r335_20261027.report_exports drop constraint report_exports_actor_id_fkey;
alter table sellerpiece_r335_20261027.report_exports add constraint report_exports_actor_id_fkey foreign key(actor_id) references auth.users(id) on delete set null;
alter table sellerpiece_r335_20261027_private.oauth_states drop constraint oauth_states_user_id_fkey;
alter table sellerpiece_r335_20261027_private.oauth_states add constraint oauth_states_user_id_fkey foreign key(user_id) references auth.users(id) on delete cascade;
create or replace function sellerpiece_r335_20261027_private.active_seller_session() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.sessions s where s.user_id=(select auth.uid()) and s.id=case when (select auth.jwt()->>'session_id') ~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$' then (select auth.jwt()->>'session_id')::uuid else null end)
$$;
commit;

-- Source 20261014141331_saas_access_indexes.sql
begin;
create index oauth_states_tenant on sellerpiece_r335_20261027_private.oauth_states(tenant_id);
create index oauth_states_user on sellerpiece_r335_20261027_private.oauth_states(user_id);
create index account_profiles_workspace on sellerpiece_r335_20261027.account_profiles(default_workspace);
create index audit_logs_actor on sellerpiece_r335_20261027.audit_logs(actor_id);
create index audit_logs_workspace on sellerpiece_r335_20261027.audit_logs(tenant_id,created_at desc);
create index inventory_movements_product on sellerpiece_r335_20261027.inventory_movements(tenant_id,product_id);
create index order_items_product on sellerpiece_r335_20261027.order_items(tenant_id,product_id);
create index product_variations_product on sellerpiece_r335_20261027.product_variations(tenant_id,product_id);
create index reconciliations_workspace on sellerpiece_r335_20261027.reconciliations(tenant_id);
create index report_exports_actor on sellerpiece_r335_20261027.report_exports(actor_id);
drop policy tenant_write on sellerpiece_r335_20261027.saved_reports;
do $$declare action text;begin
 foreach action in array array['insert','update','delete'] loop
  execute format('create policy tenant_%s on sellerpiece_r335_20261027.saved_reports for %s to authenticated %s', action,action,case when action='insert' then 'with check(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=saved_reports.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin'')))' when action='delete' then 'using(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=saved_reports.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin'')))' else 'using(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=saved_reports.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin''))) with check(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=saved_reports.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin'')))' end);
 end loop;
end $$;
commit;

-- Source 20261014142414_seller_import_boundaries.sql
begin;
create or replace function sellerpiece_r335_20261027.import_seller_records(p_actor uuid,p_tenant uuid,p_records jsonb) returns void language plpgsql security invoker set search_path='' as $$
declare r jsonb;
begin
 if not exists(select 1 from sellerpiece_r335_20261027.memberships m join sellerpiece_r335_20261027.account_profiles a on a.user_id=m.user_id where m.user_id=p_actor and m.tenant_id=p_tenant and m.role in ('owner','admin') and a.approval='approved') then raise exception 'Workspace access denied'; end if;
 if jsonb_array_length(coalesce(p_records->'products','[]'))+jsonb_array_length(coalesce(p_records->'orders','[]'))+jsonb_array_length(coalesce(p_records->'events','[]'))+jsonb_array_length(coalesce(p_records->'campaigns','[]'))>1000 then raise exception 'Import exceeds batch limit'; end if;
 perform 1 from sellerpiece_r335_20261027.tenants where id=p_tenant for update;
 for r in select value from jsonb_array_elements(coalesce(p_records->'products','[]')) loop
  if exists(select 1 from sellerpiece_r335_20261027.products where tenant_id=p_tenant and id=r->>'id' and (marketplace<>r->>'marketplace' or currency<>r->>'currency')) then raise exception 'Product marketplace and currency are immutable; use a new product ID'; end if;
  insert into sellerpiece_r335_20261027.products(tenant_id,id,marketplace,currency,data) values(p_tenant,r->>'id',r->>'marketplace',r->>'currency',r) on conflict(tenant_id,id) do update set data=excluded.data,marketplace=excluded.marketplace,currency=excluded.currency,updated_at=now();
  insert into sellerpiece_r335_20261027.cost_history(tenant_id,product_id,effective_date,unit_cost,currency) values(p_tenant,r->>'id','1970-01-01',(r->>'cost')::bigint,r->>'currency') on conflict(tenant_id,product_id,effective_date) do nothing;
 end loop;
 for r in select value from jsonb_array_elements(coalesce(p_records->'orders','[]')) loop
  if not exists(select 1 from sellerpiece_r335_20261027.products where tenant_id=p_tenant and id=r->>'productId' and marketplace=r->>'marketplace' and currency=r->>'currency') then raise exception 'Order product unavailable in workspace marketplace'; end if;
  insert into sellerpiece_r335_20261027.orders(tenant_id,id,marketplace,currency,order_date,data) values(p_tenant,r->>'id',r->>'marketplace',r->>'currency',(r->>'date')::date,r) on conflict(tenant_id,marketplace,id) do update set data=excluded.data,order_date=excluded.order_date,updated_at=now();
 end loop;
 for r in select value from jsonb_array_elements(coalesce(p_records->'events','[]')) loop
  if r ? 'productId' and not exists(select 1 from sellerpiece_r335_20261027.products where tenant_id=p_tenant and id=r->>'productId' and marketplace=r->>'marketplace' and currency=r->>'currency') then raise exception 'Event product unavailable in workspace marketplace'; end if;
  r:=r||jsonb_build_object('tenantId',p_tenant,'source','manual');
  insert into sellerpiece_r335_20261027.financial_events(tenant_id,id,marketplace,currency,source,component_key,kind,amount,event_date,status,data) values(p_tenant,r->>'id',r->>'marketplace',r->>'currency','manual',r->>'componentKey',r->>'kind',(r->>'amount')::bigint,(r->>'date')::date,r->>'status',r) on conflict(tenant_id,marketplace,source,id) do update set data=excluded.data,amount=excluded.amount,event_date=excluded.event_date,status=excluded.status,kind=excluded.kind,component_key=excluded.component_key;
 end loop;
 for r in select value from jsonb_array_elements(coalesce(p_records->'campaigns','[]')) loop
  if not exists(select 1 from sellerpiece_r335_20261027.products where tenant_id=p_tenant and id=r->>'productId' and marketplace=r->>'marketplace' and currency=r->>'currency') then raise exception 'Campaign product unavailable'; end if;
  insert into sellerpiece_r335_20261027.campaigns(tenant_id,id,data) values(p_tenant,r->>'id',r) on conflict(tenant_id,id) do update set data=excluded.data;
 end loop;
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'manual_records_imported','products_orders_finance_campaigns');
end $$;

commit;

-- Source 20261014143650_manual_order_estimates.sql
begin;
create or replace function sellerpiece_r335_20261027.import_seller_records(p_actor uuid,p_tenant uuid,p_records jsonb) returns void language plpgsql security invoker set search_path='' as $$
declare r jsonb; estimate jsonb; kind text; amount bigint; unit_cost bigint;
begin
 if not exists(select 1 from sellerpiece_r335_20261027.memberships m join sellerpiece_r335_20261027.account_profiles a on a.user_id=m.user_id where m.user_id=p_actor and m.tenant_id=p_tenant and m.role in ('owner','admin') and a.approval='approved') then raise exception 'Workspace access denied'; end if;
 if jsonb_array_length(coalesce(p_records->'products','[]'))+jsonb_array_length(coalesce(p_records->'orders','[]'))+jsonb_array_length(coalesce(p_records->'events','[]'))+jsonb_array_length(coalesce(p_records->'campaigns','[]'))>1000 then raise exception 'Import exceeds batch limit'; end if;
 perform 1 from sellerpiece_r335_20261027.tenants where id=p_tenant for update;
 for r in select value from jsonb_array_elements(coalesce(p_records->'products','[]')) loop
  if exists(select 1 from sellerpiece_r335_20261027.products where tenant_id=p_tenant and id=r->>'id' and (marketplace<>r->>'marketplace' or currency<>r->>'currency')) then raise exception 'Product marketplace and currency are immutable; use a new product ID'; end if;
  insert into sellerpiece_r335_20261027.products(tenant_id,id,marketplace,currency,data) values(p_tenant,r->>'id',r->>'marketplace',r->>'currency',r) on conflict(tenant_id,id) do update set data=excluded.data,marketplace=excluded.marketplace,currency=excluded.currency,updated_at=now();
  insert into sellerpiece_r335_20261027.cost_history(tenant_id,product_id,effective_date,unit_cost,currency) values(p_tenant,r->>'id','1970-01-01',(r->>'cost')::bigint,r->>'currency') on conflict(tenant_id,product_id,effective_date) do nothing;
 end loop;
 for r in select value from jsonb_array_elements(coalesce(p_records->'orders','[]')) loop
  if not exists(select 1 from sellerpiece_r335_20261027.products where tenant_id=p_tenant and id=r->>'productId' and marketplace=r->>'marketplace' and currency=r->>'currency') then raise exception 'Order product unavailable in workspace marketplace'; end if;
  insert into sellerpiece_r335_20261027.orders(tenant_id,id,marketplace,currency,order_date,data) values(p_tenant,r->>'id',r->>'marketplace',r->>'currency',(r->>'date')::date,r) on conflict(tenant_id,marketplace,id) do update set data=excluded.data,order_date=excluded.order_date,updated_at=now();
  insert into sellerpiece_r335_20261027.order_items(tenant_id,id,order_id,marketplace,product_id,units,data) values(p_tenant,(r->>'marketplace')||':'||(r->>'id'),r->>'id',r->>'marketplace',r->>'productId',(r->>'units')::integer,r) on conflict(tenant_id,id) do update set units=excluded.units,data=excluded.data,product_id=excluded.product_id;
  if r->>'status'='Cancelled' then
   delete from sellerpiece_r335_20261027.financial_events where tenant_id=p_tenant and marketplace=r->>'marketplace' and source in ('manual-order-estimate','configured-cogs') and id in ((r->>'id')||':sale',(r->>'id')||':cogs');
  else
   select h.unit_cost into unit_cost from sellerpiece_r335_20261027.cost_history h where h.tenant_id=p_tenant and h.product_id=r->>'productId' and h.effective_date<=(r->>'date')::date order by h.effective_date desc limit 1;
   foreach kind in array array['sale','cogs'] loop
    amount:=case when kind='sale' then (r->>'sales')::bigint else coalesce(unit_cost,0)*(r->>'units')::bigint end;
    estimate:=jsonb_build_object('id',(r->>'id')||':'||kind,'tenantId',p_tenant,'marketplace',r->>'marketplace','currency',r->>'currency','date',r->>'date','kind',kind,'amount',amount,'productId',r->>'productId','orderId',r->>'id','status','estimated','source',case when kind='sale' then 'manual-order-estimate' else 'configured-cogs' end,'componentKey',(r->>'id')||':'||(r->>'productId')||':'||kind);
    insert into sellerpiece_r335_20261027.financial_events(tenant_id,id,marketplace,currency,source,component_key,kind,amount,event_date,status,data) values(p_tenant,estimate->>'id',estimate->>'marketplace',estimate->>'currency',estimate->>'source',estimate->>'componentKey',kind,amount,(estimate->>'date')::date,'estimated',estimate) on conflict(tenant_id,marketplace,source,id) do update set data=excluded.data,amount=excluded.amount,event_date=excluded.event_date;
   end loop;
  end if;
 end loop;
 for r in select value from jsonb_array_elements(coalesce(p_records->'events','[]')) loop
  if r ? 'productId' and not exists(select 1 from sellerpiece_r335_20261027.products where tenant_id=p_tenant and id=r->>'productId' and marketplace=r->>'marketplace' and currency=r->>'currency') then raise exception 'Event product unavailable in workspace marketplace'; end if;
  if r ? 'orderId' and not exists(select 1 from sellerpiece_r335_20261027.orders where tenant_id=p_tenant and id=r->>'orderId' and marketplace=r->>'marketplace') then raise exception 'Event order unavailable'; end if;
  if r ? 'orderId' and r ? 'productId' and r->>'kind' in ('sale','cogs') then r:=r||jsonb_build_object('componentKey',(r->>'orderId')||':'||(r->>'productId')||':'||(r->>'kind')); end if;
  r:=r||jsonb_build_object('tenantId',p_tenant,'source','manual');
  insert into sellerpiece_r335_20261027.financial_events(tenant_id,id,marketplace,currency,source,component_key,kind,amount,event_date,status,data) values(p_tenant,r->>'id',r->>'marketplace',r->>'currency','manual',r->>'componentKey',r->>'kind',(r->>'amount')::bigint,(r->>'date')::date,r->>'status',r) on conflict(tenant_id,marketplace,source,id) do update set data=excluded.data,amount=excluded.amount,event_date=excluded.event_date,status=excluded.status,kind=excluded.kind,component_key=excluded.component_key;
 end loop;
 for r in select value from jsonb_array_elements(coalesce(p_records->'campaigns','[]')) loop
  if not exists(select 1 from sellerpiece_r335_20261027.products where tenant_id=p_tenant and id=r->>'productId' and marketplace=r->>'marketplace' and currency=r->>'currency') then raise exception 'Campaign product unavailable'; end if;
  insert into sellerpiece_r335_20261027.campaigns(tenant_id,id,data) values(p_tenant,r->>'id',r) on conflict(tenant_id,id) do update set data=excluded.data;
 end loop;
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'manual_records_imported','products_orders_finance_campaigns');
end $$;

commit;

-- Source 20261014144235_financial_window_reconciliation.sql
begin;
-- Reconcile actual replacements across all dates before period filtering.
create function sellerpiece_r335_20261027.financial_window(p_tenant uuid,p_start date,p_end date) returns setof sellerpiece_r335_20261027.financial_events language sql stable security invoker set search_path='' as $$
 select e.* from sellerpiece_r335_20261027.financial_events e
 where e.tenant_id=p_tenant and e.event_date between p_start and p_end
 and (e.status='actual' or not exists(
  select 1 from sellerpiece_r335_20261027.financial_events a where a.tenant_id=e.tenant_id and a.marketplace=e.marketplace and a.status='actual'
  and (a.component_key=e.component_key or (a.data->>'orderId'=e.data->>'orderId' and a.kind=e.kind and not (a.data ? 'productId')))
 ))
$$;
revoke all on function sellerpiece_r335_20261027.financial_window(uuid,date,date) from public,anon;
grant execute on function sellerpiece_r335_20261027.financial_window(uuid,date,date) to authenticated,service_role;
create index events_actual_order_totals on sellerpiece_r335_20261027.financial_events(tenant_id,marketplace,(data->>'orderId'),kind) where status='actual' and not(data ? 'productId');
commit;

-- Source 20261014151320_public_verified_signup.sql
begin;
-- Registration is sellerpiece_r335_20261027. Email ownership, active sessions and tenant membership
-- remain independently enforced; user metadata never grants these privileges.
alter table sellerpiece_r335_20261027.account_profiles alter column approval set default 'approved';
update sellerpiece_r335_20261027.account_profiles set approval='approved',updated_at=now() where approval='pending';
create or replace function sellerpiece_r335_20261027_private.active_seller_session() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id
 where s.user_id=(select auth.uid()) and u.email_confirmed_at is not null
 and s.id=case when (select auth.jwt()->>'session_id') ~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$' then (select auth.jwt()->>'session_id')::uuid else null end)
$$;
revoke all on function sellerpiece_r335_20261027_private.active_seller_session() from public,anon;
grant execute on function sellerpiece_r335_20261027_private.active_seller_session() to authenticated;
commit;

-- Source 20261015072721_listing_draft_infrastructure.sql
begin;
create table sellerpiece_r335_20261027.listing_definitions(
 tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,
 id uuid not null default gen_random_uuid(),seller_id text not null,marketplace text not null check(marketplace in ('IN','US')),
 product_type text not null,requirements text not null check(requirements in ('LISTING','LISTING_OFFER')),
 fetched_at timestamptz not null default now(),version text not null,checksum text not null,schema_data jsonb not null,groups jsonb not null default '{}',
 primary key(tenant_id,id),check(jsonb_typeof(schema_data)='object')
);
create index listing_definition_lookup on sellerpiece_r335_20261027.listing_definitions(tenant_id,seller_id,marketplace,product_type,requirements,fetched_at desc);
create table sellerpiece_r335_20261027.listing_drafts(
 tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,id uuid not null default gen_random_uuid(),revision bigint not null default 1 check(revision>0),
 data jsonb not null,definition_id uuid,updated_at timestamptz not null default now(),
 sku text generated always as(data->>'sku') stored,marketplace text generated always as(data->>'marketplace') stored,
 search_text text generated always as(lower(coalesce(data->>'name','')||' '||coalesce(data->>'sku',''))) stored,
 archived boolean generated always as((data->>'archived')::boolean) stored,
 primary key(tenant_id,id),foreign key(tenant_id,definition_id) references sellerpiece_r335_20261027.listing_definitions(tenant_id,id),
 check(jsonb_typeof(data)='object' and octet_length(data::text)<=250000),check(marketplace in ('IN','US')),
 check(length(data->>'name') between 1 and 200),check(length(sku)<=200)
);
create unique index listing_active_sku on sellerpiece_r335_20261027.listing_drafts(tenant_id,marketplace,sku) where archived=false and sku<>'';
create index listing_draft_page on sellerpiece_r335_20261027.listing_drafts(tenant_id,updated_at desc,id);
create table sellerpiece_r335_20261027.listing_revisions(
 tenant_id uuid not null,draft_id uuid not null,revision bigint not null,data jsonb not null,definition_id uuid,actor_id uuid not null references auth.users(id),created_at timestamptz not null default now(),
 primary key(tenant_id,draft_id,revision),foreign key(tenant_id,draft_id) references sellerpiece_r335_20261027.listing_drafts(tenant_id,id) on delete cascade
);
create index listing_revision_actor on sellerpiece_r335_20261027.listing_revisions(actor_id);
create table sellerpiece_r335_20261027.listing_submissions(
 tenant_id uuid not null,id uuid not null,draft_id uuid not null,revision bigint not null,status text not null check(status in ('intent','accepted','rejected','uncertain','observed')),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),result jsonb not null default '{}',
 primary key(tenant_id,id),foreign key(tenant_id,draft_id,revision) references sellerpiece_r335_20261027.listing_revisions(tenant_id,draft_id,revision)
);
create index listing_submission_history on sellerpiece_r335_20261027.listing_submissions(tenant_id,draft_id,created_at desc);
do $$declare t text;begin
 foreach t in array array['listing_definitions','listing_drafts','listing_revisions','listing_submissions'] loop
  execute format('alter table sellerpiece_r335_20261027.%I enable row level security',t);
  execute format('create policy tenant_read on sellerpiece_r335_20261027.%I for select to authenticated using(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',t,t);
  execute format('grant select on sellerpiece_r335_20261027.%I to authenticated',t);
  execute format('grant all on sellerpiece_r335_20261027.%I to service_role',t);
 end loop;
end $$;
create function sellerpiece_r335_20261027_private.listing_writer(p_actor uuid,p_tenant uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from sellerpiece_r335_20261027.memberships m join sellerpiece_r335_20261027.account_profiles a on a.user_id=m.user_id join auth.users u on u.id=a.user_id
 where m.user_id=p_actor and m.tenant_id=p_tenant and m.role in ('owner','admin') and a.approval='approved' and u.email_confirmed_at is not null)
$$;
revoke all on function sellerpiece_r335_20261027_private.listing_writer(uuid,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027_private.listing_writer(uuid,uuid) to service_role;
create function sellerpiece_r335_20261027.save_listing_draft(p_actor uuid,p_tenant uuid,p_id uuid,p_expected bigint,p_data jsonb,p_definition uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare actual bigint; saved sellerpiece_r335_20261027.listing_drafts;
begin
 if not sellerpiece_r335_20261027_private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 if p_data->>'marketplace' not in ('IN','US') or length(trim(p_data->>'name')) not between 1 and 200 or octet_length(p_data::text)>250000 then raise exception 'Invalid listing draft';end if;
 if p_definition is not null and not exists(select 1 from sellerpiece_r335_20261027.listing_definitions where tenant_id=p_tenant and id=p_definition and marketplace=p_data->>'marketplace' and product_type=p_data->>'productType' and requirements=case when p_data->>'creationType'='offer' then 'LISTING_OFFER' else 'LISTING' end) then raise exception 'Definition scope mismatch';end if;
 if p_expected=0 then
  insert into sellerpiece_r335_20261027.listing_drafts(tenant_id,id,data,definition_id) values(p_tenant,p_id,p_data,p_definition) returning * into saved;
 else
  select revision into actual from sellerpiece_r335_20261027.listing_drafts where tenant_id=p_tenant and id=p_id for update;
  if actual is null or actual<>p_expected then raise exception 'Listing draft changed; reload before saving';end if;
  update sellerpiece_r335_20261027.listing_drafts set data=p_data,definition_id=p_definition,revision=revision+1,updated_at=now() where tenant_id=p_tenant and id=p_id returning * into saved;
 end if;
 insert into sellerpiece_r335_20261027.listing_revisions(tenant_id,draft_id,revision,data,definition_id,actor_id) values(p_tenant,p_id,saved.revision,p_data,p_definition,p_actor);
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'listing_draft_saved','listing_draft:'||p_id::text);
 return to_jsonb(saved);
end $$;
revoke all on function sellerpiece_r335_20261027.save_listing_draft(uuid,uuid,uuid,bigint,jsonb,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.save_listing_draft(uuid,uuid,uuid,bigint,jsonb,uuid) to service_role;
create function sellerpiece_r335_20261027.record_listing_submission(p_actor uuid,p_tenant uuid,p_id uuid,p_draft uuid,p_revision bigint,p_status text,p_result jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare saved sellerpiece_r335_20261027.listing_submissions; actual bigint;
begin
 if not sellerpiece_r335_20261027_private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 select * into saved from sellerpiece_r335_20261027.listing_submissions where tenant_id=p_tenant and id=p_id for update;
 if found then
  if saved.draft_id<>p_draft or saved.revision<>p_revision then raise exception 'Submission request ID already used';end if;
  if p_status='intent' then return to_jsonb(saved)||'{"replayed":true}';end if;
  if saved.status not in ('intent','accepted','uncertain','observed') then return to_jsonb(saved)||'{"replayed":true}';end if;
  update sellerpiece_r335_20261027.listing_submissions set status=p_status,result=result||p_result,updated_at=now() where tenant_id=p_tenant and id=p_id returning * into saved;
 else
  if p_status<>'intent' then raise exception 'Submission intent required';end if;
  select revision into actual from sellerpiece_r335_20261027.listing_drafts where tenant_id=p_tenant and id=p_draft and not archived for update;
  if actual is null or actual<>p_revision then raise exception 'Listing draft changed; reload before submission';end if;
  insert into sellerpiece_r335_20261027.listing_submissions(tenant_id,id,draft_id,revision,status,result) values(p_tenant,p_id,p_draft,p_revision,p_status,p_result) returning * into saved;
 end if;
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'listing_submission_'||p_status,'listing_submission:'||p_id::text);
 return to_jsonb(saved)||'{"replayed":false}';
end $$;
revoke all on function sellerpiece_r335_20261027.record_listing_submission(uuid,uuid,uuid,uuid,bigint,text,jsonb) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.record_listing_submission(uuid,uuid,uuid,uuid,bigint,text,jsonb) to service_role;
commit;

-- Source 20261015075102_listing_submission_revision_guard.sql
begin;
-- Different request IDs cannot duplicate a persistent write for one snapshot.
create unique index listing_submission_once_per_revision on sellerpiece_r335_20261027.listing_submissions(tenant_id,draft_id,revision) where status<>'rejected';
create index listing_draft_definition_reference on sellerpiece_r335_20261027.listing_drafts(tenant_id,definition_id);
commit;

-- Source 20261015083503_bulk_listing_jobs.sql
begin;
create table sellerpiece_r335_20261027.listing_bulk_jobs(
 tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,id uuid not null,actor_id uuid not null,
 revision bigint not null check(revision>0),data jsonb not null,updated_at timestamptz not null default now(),
 status text generated always as(data->>'status') stored,
 summary_data jsonb generated always as ((data-'rows'-'history'-'redo'-'report'-'counts') || coalesce(data->'counts','{}'::jsonb)) stored,
 primary key(tenant_id,id),foreign key(tenant_id,actor_id) references sellerpiece_r335_20261027.memberships(tenant_id,user_id),
 check(jsonb_typeof(data->'rows')='array' and jsonb_array_length(data->'rows') between 1 and 5000),
 check(octet_length(data::text)<=16000000),check(status in ('draft','queued','processing','waiting_authorization','completed','partially_completed','failed','cancelled','requires_reconciliation'))
);
create index listing_bulk_jobs_page on sellerpiece_r335_20261027.listing_bulk_jobs(tenant_id,updated_at desc,id);
create index listing_bulk_jobs_queue on sellerpiece_r335_20261027.listing_bulk_jobs(status,updated_at) where status in ('queued','processing');
create table sellerpiece_r335_20261027.listing_bulk_files(
 tenant_id uuid not null,id uuid not null,filename text not null,content text not null,checksum text not null,created_at timestamptz not null default now(),
 primary key(tenant_id,id),foreign key(tenant_id,id) references sellerpiece_r335_20261027.listing_bulk_jobs(tenant_id,id) on delete cascade,
 check(length(content)<=11184812)
);
create table sellerpiece_r335_20261027.listing_bulk_templates(
 tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,id uuid not null,data jsonb not null,updated_at timestamptz not null default now(),
 primary key(tenant_id,id),check(octet_length(data::text)<=250000)
);
create table sellerpiece_r335_20261027.listing_bulk_claims(
 tenant_id uuid not null,marketplace text not null check(marketplace in ('IN','US')),sku text not null,job_id uuid not null,
 primary key(tenant_id,marketplace,sku),foreign key(tenant_id,job_id) references sellerpiece_r335_20261027.listing_bulk_jobs(tenant_id,id) on delete cascade
);
create index listing_bulk_claim_job on sellerpiece_r335_20261027.listing_bulk_claims(tenant_id,job_id);
do $$declare t text;begin
 foreach t in array array['listing_bulk_jobs','listing_bulk_files','listing_bulk_templates','listing_bulk_claims'] loop
  execute format('alter table sellerpiece_r335_20261027.%I enable row level security',t);
  execute format('revoke all on sellerpiece_r335_20261027.%I from anon,authenticated',t);
  execute format('grant select on sellerpiece_r335_20261027.%I to authenticated',t);
  execute format('grant all on sellerpiece_r335_20261027.%I to service_role',t);
  execute format('create policy tenant_read on sellerpiece_r335_20261027.%I for select to authenticated using(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',t,t);
 end loop;
end $$;
create function sellerpiece_r335_20261027.save_bulk_listing_job(p_actor uuid,p_tenant uuid,p_id uuid,p_expected bigint,p_data jsonb,p_file jsonb default null) returns jsonb language plpgsql security invoker set search_path='' as $$
declare saved sellerpiece_r335_20261027.listing_bulk_jobs;actual bigint;
begin
 if not sellerpiece_r335_20261027_private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 if p_expected=0 then
  insert into sellerpiece_r335_20261027.listing_bulk_jobs(tenant_id,id,actor_id,revision,data) values(p_tenant,p_id,p_actor,1,p_data) returning * into saved;
 else
  select revision into actual from sellerpiece_r335_20261027.listing_bulk_jobs where tenant_id=p_tenant and id=p_id for update;
  if actual is null or actual<>p_expected then raise exception 'Bulk job changed; reload';end if;
  update sellerpiece_r335_20261027.listing_bulk_jobs set revision=revision+1,data=p_data,updated_at=now() where tenant_id=p_tenant and id=p_id returning * into saved;
 end if;
 if p_file is not null then
  if p_expected<>0 then raise exception 'Original file is immutable';end if;
  insert into sellerpiece_r335_20261027.listing_bulk_files(tenant_id,id,filename,content,checksum) values(p_tenant,p_id,p_file->>'filename',p_file->>'content',p_file->>'checksum');
 end if;
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'bulk_listing_'||(p_data->>'status'),'bulk_listing:'||p_id::text);
 return to_jsonb(saved);
end $$;
revoke all on function sellerpiece_r335_20261027.save_bulk_listing_job(uuid,uuid,uuid,bigint,jsonb,jsonb) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.save_bulk_listing_job(uuid,uuid,uuid,bigint,jsonb,jsonb) to service_role;
create function sellerpiece_r335_20261027.save_bulk_listing_template(p_actor uuid,p_tenant uuid,p_id uuid,p_data jsonb) returns void language plpgsql security invoker set search_path='' as $$
begin
 if not sellerpiece_r335_20261027_private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 insert into sellerpiece_r335_20261027.listing_bulk_templates(tenant_id,id,data) values(p_tenant,p_id,p_data) on conflict(tenant_id,id) do update set data=excluded.data,updated_at=now();
end $$;
revoke all on function sellerpiece_r335_20261027.save_bulk_listing_template(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.save_bulk_listing_template(uuid,uuid,uuid,jsonb) to service_role;
create function sellerpiece_r335_20261027.reserve_bulk_listing_feed(p_actor uuid,p_tenant uuid,p_id uuid,p_revision bigint,p_lease text) returns void language plpgsql security invoker set search_path='' as $$
declare j sellerpiece_r335_20261027.listing_bulk_jobs; r jsonb; other uuid;
begin
 if not sellerpiece_r335_20261027_private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 select * into j from sellerpiece_r335_20261027.listing_bulk_jobs where tenant_id=p_tenant and id=p_id for update;
 if j.id is null or j.revision<>p_revision or j.status<>'processing' or j.data->>'leaseToken' is distinct from p_lease or (j.data->>'leaseUntil')::timestamptz<now() then raise exception 'Worker lease changed';end if;
 for r in select value from jsonb_array_elements(j.data->'rows') loop
  if length(coalesce(r->'data'->>'sku',''))=0 then raise exception 'SKU required';end if;
  insert into sellerpiece_r335_20261027.listing_bulk_claims(tenant_id,marketplace,sku,job_id) values(p_tenant,j.data->>'marketplace',r->'data'->>'sku',p_id) on conflict do nothing;
  select job_id into other from sellerpiece_r335_20261027.listing_bulk_claims where tenant_id=p_tenant and marketplace=j.data->>'marketplace' and sku=r->'data'->>'sku' for update;
  if other<>p_id then
   if not exists(select 1 from sellerpiece_r335_20261027.listing_bulk_jobs prior where prior.tenant_id=p_tenant and prior.id=other and prior.status in ('partially_completed','failed') and prior.data->>'feedId' is not null and exists(select 1 from jsonb_array_elements(prior.data->'rows') x where x->'data'->>'sku'=r->'data'->>'sku' and x->>'status'='failed')) then raise exception 'SKU reserved by another bulk submission';end if;
   update sellerpiece_r335_20261027.listing_bulk_claims set job_id=p_id where tenant_id=p_tenant and marketplace=j.data->>'marketplace' and sku=r->'data'->>'sku';
  end if;
 end loop;
end $$;
revoke all on function sellerpiece_r335_20261027.reserve_bulk_listing_feed(uuid,uuid,uuid,bigint,text) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.reserve_bulk_listing_feed(uuid,uuid,uuid,bigint,text) to service_role;
commit;

-- Source 20261015085812_bulk_job_actor_history.sql
begin;
-- A historical job actor is an account identity, not a permanent workspace membership.
-- Current membership is still verified by listing_writer on every save/worker claim.
alter table sellerpiece_r335_20261027.listing_bulk_jobs drop constraint listing_bulk_jobs_tenant_id_actor_id_fkey;
alter table sellerpiece_r335_20261027.listing_bulk_jobs add constraint listing_bulk_job_actor_account_fkey foreign key(actor_id) references sellerpiece_r335_20261027.account_profiles(user_id);
create index listing_bulk_job_actor on sellerpiece_r335_20261027.listing_bulk_jobs(actor_id);
commit;

-- Source 20261015124032_platform_operations_foundation.sql
begin;
create table sellerpiece_r335_20261027_private.worker_health(
 name text primary key,started_at timestamptz,finished_at timestamptz,last_success_at timestamptz,status text not null,jobs_processed integer not null default 0,error_category text,
 check(status in ('running','succeeded','failed'))
);
alter table sellerpiece_r335_20261027_private.worker_health enable row level security;
revoke all on sellerpiece_r335_20261027_private.worker_health from public,anon,authenticated;
grant all on sellerpiece_r335_20261027_private.worker_health to service_role;
create policy service_access on sellerpiece_r335_20261027_private.worker_health to service_role using(true) with check(true);
create function sellerpiece_r335_20261027.eligible_bulk_dispatch(p_limit integer default 2) returns table(tenant_id uuid,id uuid,actor_id uuid) language sql security invoker set search_path='' as $$
 select j.tenant_id,j.id,j.actor_id from sellerpiece_r335_20261027.listing_bulk_jobs j
 where (j.status='queued' or (j.status='processing' and (j.data->>'leaseUntil')::timestamptz<now()))
 and j.data->>'task' in ('validate','poll') and sellerpiece_r335_20261027_private.listing_writer(j.actor_id,j.tenant_id)
 order by j.updated_at,j.id limit greatest(1,least(p_limit,3))
$$;
revoke all on function sellerpiece_r335_20261027.eligible_bulk_dispatch(integer) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.eligible_bulk_dispatch(integer) to service_role;
create function sellerpiece_r335_20261027.record_dispatch_health(p_status text,p_processed integer,p_error text default null) returns void language sql security invoker set search_path='' as $$
 insert into sellerpiece_r335_20261027_private.worker_health(name,started_at,finished_at,last_success_at,status,jobs_processed,error_category)
 values('dispatcher',now(),case when p_status<>'running' then now() end,case when p_status='succeeded' then now() end,p_status,p_processed,left(p_error,80))
 on conflict(name) do update set started_at=case when p_status='running' then now() else sellerpiece_r335_20261027_private.worker_health.started_at end,finished_at=excluded.finished_at,
 last_success_at=coalesce(excluded.last_success_at,sellerpiece_r335_20261027_private.worker_health.last_success_at),status=excluded.status,jobs_processed=excluded.jobs_processed,error_category=excluded.error_category
$$;
revoke all on function sellerpiece_r335_20261027.record_dispatch_health(text,integer,text) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.record_dispatch_health(text,integer,text) to service_role;
commit;

-- Source 20261015124706_catalog_sync_watermarks.sql
begin;
create table sellerpiece_r335_20261027.catalog_sync_watermarks(
 tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,marketplace text not null check(marketplace in ('IN','US')),seller_id text not null,last_success_at timestamptz not null,
 primary key(tenant_id,marketplace)
);
alter table sellerpiece_r335_20261027.catalog_sync_watermarks enable row level security;
revoke all on sellerpiece_r335_20261027.catalog_sync_watermarks from anon,authenticated;
grant select on sellerpiece_r335_20261027.catalog_sync_watermarks to authenticated;
grant all on sellerpiece_r335_20261027.catalog_sync_watermarks to service_role;
create policy tenant_read on sellerpiece_r335_20261027.catalog_sync_watermarks for select to authenticated using(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=catalog_sync_watermarks.tenant_id and m.user_id=(select auth.uid())));
commit;

-- Source 20261015125158_platform_admin_control_center.sql
begin;
create table sellerpiece_r335_20261027_private.platform_owners(user_id uuid primary key references sellerpiece_r335_20261027.account_profiles(user_id) on delete cascade,enabled boolean not null default true,created_at timestamptz not null default now());
create table sellerpiece_r335_20261027_private.platform_activity(user_id uuid primary key references sellerpiece_r335_20261027.account_profiles(user_id) on delete cascade,last_seen timestamptz not null default now());
create table sellerpiece_r335_20261027_private.platform_events(
 id uuid primary key default gen_random_uuid(),occurred_at timestamptz not null default now(),surface text not null check(surface in ('sellerpiece_r335_20261027','app','admin','system')),
 kind text not null check(kind in ('login_success','login_failure','authenticated_activity','api_error','slow_request','provider_check','page_view','signup','admin_denied')),
 user_id uuid references sellerpiece_r335_20261027.account_profiles(user_id) on delete set null,visitor_hash text,session_hash text,route text not null default '',referrer_host text,
 severity text not null default 'info' check(severity in ('info','warning','error')),category text not null default '',request_id uuid,duration_ms integer,
 provider text,token_input bigint,token_output bigint,cost_minor bigint,currency text,resolved boolean not null default false,
 check(length(route)<=200 and length(category)<=80 and length(referrer_host)<=200),check(visitor_hash is null or length(visitor_hash)=64),check(session_hash is null or length(session_hash)=64)
);
create index platform_events_time on sellerpiece_r335_20261027_private.platform_events(occurred_at desc,id);
create index platform_events_user on sellerpiece_r335_20261027_private.platform_events(user_id,occurred_at desc);
create index platform_events_visitor on sellerpiece_r335_20261027_private.platform_events(visitor_hash,occurred_at) where visitor_hash is not null;
create index platform_events_session on sellerpiece_r335_20261027_private.platform_events(session_hash,occurred_at,id) where session_hash is not null;
create unique index platform_activity_daily on sellerpiece_r335_20261027_private.platform_events(user_id,((occurred_at at time zone 'UTC')::date)) where kind='authenticated_activity';
create unique index platform_signup_user on sellerpiece_r335_20261027_private.platform_events(user_id) where kind='signup' and user_id is not null;
create table sellerpiece_r335_20261027_private.platform_api_windows(minute timestamptz not null,surface text not null,route text not null,requests bigint not null default 0,failures bigint not null default 0,duration_total bigint not null default 0,max_duration integer not null default 0,primary key(minute,surface,route));
create table sellerpiece_r335_20261027_private.platform_admin_audit(id uuid primary key default gen_random_uuid(),actor_id uuid not null references sellerpiece_r335_20261027.account_profiles(user_id),action text not null,target text not null,details jsonb not null default '{}',created_at timestamptz not null default now(),check(octet_length(details::text)<2000));
create index platform_admin_audit_actor on sellerpiece_r335_20261027_private.platform_admin_audit(actor_id,created_at desc);
create table sellerpiece_r335_20261027_private.platform_providers(id text primary key check(id in ('nvidia','groq')),settings jsonb not null,ciphertext text,key_id text,updated_at timestamptz not null default now(),verified_at timestamptz,http_status integer,latency_ms integer,check(octet_length(settings::text)<4000));
create table sellerpiece_r335_20261027_private.platform_exports(id uuid primary key default gen_random_uuid(),actor_id uuid not null references sellerpiece_r335_20261027.account_profiles(user_id),format text not null,date_start date not null,date_end date not null,timezone text not null,rows integer not null,created_at timestamptz not null default now());
create index platform_exports_actor on sellerpiece_r335_20261027_private.platform_exports(actor_id,created_at desc);
do $$declare t text;begin
 foreach t in array array['platform_owners','platform_activity','platform_events','platform_api_windows','platform_admin_audit','platform_providers','platform_exports'] loop
 execute format('alter table sellerpiece_r335_20261027_private.%I enable row level security',t);
 execute format('revoke all on sellerpiece_r335_20261027_private.%I from public,anon,authenticated',t);
 execute format('grant all on sellerpiece_r335_20261027_private.%I to service_role',t);
 execute format('create policy service_access on sellerpiece_r335_20261027_private.%I to service_role using(true) with check(true)',t);
 end loop;
end $$;
create function sellerpiece_r335_20261027_private.platform_owner(p_actor uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from sellerpiece_r335_20261027_private.platform_owners o join sellerpiece_r335_20261027.account_profiles a on a.user_id=o.user_id join auth.users u on u.id=o.user_id where o.user_id=p_actor and o.enabled and a.approval='approved' and u.email_confirmed_at is not null)
$$;
create function sellerpiece_r335_20261027.platform_owner_status(p_actor uuid) returns boolean language sql stable security definer set search_path='' as $$select sellerpiece_r335_20261027_private.platform_owner(p_actor)$$;
create function sellerpiece_r335_20261027.platform_session_active(p_actor uuid,p_session uuid) returns boolean language sql stable security definer set search_path='' as $$ select sellerpiece_r335_20261027_private.platform_owner(p_actor) and exists(select 1 from auth.sessions where id=p_session and user_id=p_actor) $$;
create function sellerpiece_r335_20261027.record_platform_event(p_kind text,p_surface text,p_user uuid default null,p_route text default '',p_visitor text default null,p_referrer text default null,p_category text default '',p_request uuid default null,p_duration integer default null,p_provider text default null,p_session text default null) returns void language plpgsql security invoker set search_path='' as $$
begin
 if p_kind='authenticated_activity' and p_user is not null then
  insert into sellerpiece_r335_20261027_private.platform_activity(user_id,last_seen) values(p_user,now()) on conflict(user_id) do update set last_seen=now() where sellerpiece_r335_20261027_private.platform_activity.last_seen<now()-interval '5 minutes';
 end if;
 insert into sellerpiece_r335_20261027_private.platform_events(kind,surface,user_id,route,visitor_hash,session_hash,referrer_host,category,request_id,duration_ms,provider,severity)
 values(p_kind,p_surface,p_user,left(p_route,200),p_visitor,p_session,left(p_referrer,200),left(p_category,80),p_request,p_duration,p_provider,case when p_kind in ('api_error','admin_denied') then 'error' when p_kind in ('slow_request','login_failure') then 'warning' else 'info' end) on conflict do nothing;
end $$;
create function sellerpiece_r335_20261027.record_api_window(p_surface text,p_route text,p_status integer,p_duration integer) returns void language sql security invoker set search_path='' as $$
 insert into sellerpiece_r335_20261027_private.platform_api_windows(minute,surface,route,requests,failures,duration_total,max_duration) values(date_trunc('minute',now()),p_surface,left(p_route,100),1,case when p_status>=400 then 1 else 0 end,greatest(0,least(p_duration,300000)),greatest(0,least(p_duration,300000)))
 on conflict(minute,surface,route) do update set requests=sellerpiece_r335_20261027_private.platform_api_windows.requests+1,failures=sellerpiece_r335_20261027_private.platform_api_windows.failures+excluded.failures,duration_total=sellerpiece_r335_20261027_private.platform_api_windows.duration_total+excluded.duration_total,max_duration=greatest(sellerpiece_r335_20261027_private.platform_api_windows.max_duration,excluded.max_duration)
$$;
create function sellerpiece_r335_20261027.platform_snapshot(p_actor uuid,p_start date,p_end date,p_timezone text default 'UTC',p_grain text default 'day') returns jsonb language plpgsql security definer set search_path='' as $$
declare a timestamptz;b timestamptz;result jsonb;
begin
 if not sellerpiece_r335_20261027_private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;
 if p_end<p_start or p_end-p_start>366 or p_timezone not in ('UTC','Asia/Calcutta','America/New_York') or p_grain not in ('day','week','month') then raise exception 'Invalid reporting window';end if;
 a:=p_start::timestamp at time zone p_timezone;b:=(p_end+1)::timestamp at time zone p_timezone;
 result:=jsonb_build_object('asOf',now(),'timezone',p_timezone,'observedFrom',(select min(occurred_at) from sellerpiece_r335_20261027_private.platform_events),
 'users',jsonb_build_object('total',(select count(*) from auth.users),'today',(select count(*) from auth.users where created_at>=p_end::timestamp at time zone p_timezone and created_at<b),'week',(select count(*) from auth.users where created_at>=date_trunc('week',p_end::timestamp) at time zone p_timezone and created_at<b),'month',(select count(*) from auth.users where created_at>=date_trunc('month',p_end::timestamp) at time zone p_timezone and created_at<b),
 'activeDay',(select count(distinct user_id) from sellerpiece_r335_20261027_private.platform_events where kind='authenticated_activity' and occurred_at>=b-interval '1 days' and occurred_at<b),'activeWeek',(select count(distinct user_id) from sellerpiece_r335_20261027_private.platform_events where kind='authenticated_activity' and occurred_at>=b-interval '7 days' and occurred_at<b),'activeMonth',(select count(distinct user_id) from sellerpiece_r335_20261027_private.platform_events where kind='authenticated_activity' and occurred_at>=b-interval '30 days' and occurred_at<b),'activeDefinition','Unique authenticated account IDs observed by this application; not current online sessions',
 'loginSuccess',(select count(*) from sellerpiece_r335_20261027_private.platform_events where kind='login_success' and occurred_at>=a and occurred_at<b),'loginFailure',(select count(*) from sellerpiece_r335_20261027_private.platform_events where kind='login_failure' and occurred_at>=a and occurred_at<b)),
 'platform',jsonb_build_object('organizations',(select count(*) from sellerpiece_r335_20261027.tenants),'storedSellerConnections',(select count(*) from sellerpiece_r335_20261027_private.credentials where provider='sp'),'knownCatalogListings',(select count(*) from sellerpiece_r335_20261027.products),'listingDrafts',(select count(*) from sellerpiece_r335_20261027.listing_drafts),'bulkJobs',(select count(*) from sellerpiece_r335_20261027.listing_bulk_jobs),'pendingJobs',(select count(*) from sellerpiece_r335_20261027.listing_bulk_jobs where status='queued'),'activeJobs',(select count(*) from sellerpiece_r335_20261027.listing_bulk_jobs where status='processing'),'completedJobs',(select count(*) from sellerpiece_r335_20261027.listing_bulk_jobs where status='completed'),'failedJobs',(select count(*) from sellerpiece_r335_20261027.listing_bulk_jobs where status='failed'),'unresolvedJobs',(select count(*) from sellerpiece_r335_20261027.listing_bulk_jobs where status='requires_reconciliation'),'syncFailures',(select count(*) from sellerpiece_r335_20261027.sync_jobs where status='failed')),
 'traffic',jsonb_build_object('pageViews',(select count(*) from sellerpiece_r335_20261027_private.platform_events where kind='page_view' and occurred_at>=a and occurred_at<b),'uniqueVisitors',(select count(distinct visitor_hash) from sellerpiece_r335_20261027_private.platform_events where kind='page_view' and occurred_at>=a and occurred_at<b),'signupVisitors',(select count(distinct visitor_hash) from sellerpiece_r335_20261027_private.platform_events where kind='signup' and occurred_at>=a and occurred_at<b),'returningVisitors',(select count(distinct e.visitor_hash) from sellerpiece_r335_20261027_private.platform_events e where e.kind='page_view' and e.occurred_at>=a and e.occurred_at<b and exists(select 1 from sellerpiece_r335_20261027_private.platform_events prior where prior.visitor_hash=e.visitor_hash and prior.occurred_at<a)),'definition','Consented random browser identifiers, HMAC-protected; resets after 30 days or storage clearing; not unique people'),
 'api',(select jsonb_build_object('requests',coalesce(sum(requests),0),'failures',coalesce(sum(failures),0),'meanLatencyMs',round(sum(duration_total)::numeric/nullif(sum(requests),0),2),'errorRate',round(sum(failures)::numeric/nullif(sum(requests),0),4)) from sellerpiece_r335_20261027_private.platform_api_windows where minute>=a and minute<b),
 'database',jsonb_build_object('connected',true,'bytes',pg_database_size(current_database()),'bulkBytes',(select coalesce(sum(pg_total_relation_size(c.oid)),0) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='sellerpiece_r335_20261027' and c.relname in ('listing_bulk_jobs','listing_bulk_files'))),
 'worker',(select to_jsonb(w) from sellerpiece_r335_20261027_private.worker_health w where name='dispatcher'),
 'lastSuccessfulProcessing',(select max(updated_at) from sellerpiece_r335_20261027.listing_bulk_jobs where status='completed'),
 'providerUsage',(select jsonb_build_object('observedChecks',count(*),'inputTokens',sum(token_input),'outputTokens',sum(token_output),'costMinor',sum(cost_minor),'billingAccess','Not configured; no provider billing API assumed') from sellerpiece_r335_20261027_private.platform_events where kind='provider_check' and occurred_at>=a and occurred_at<b));
 return result||jsonb_build_object(
 'visitorTrend',(select coalesce(jsonb_agg(x order by x.bucket),'[]') from (select date_trunc(p_grain,occurred_at at time zone p_timezone)::date as bucket,count(*) as views,count(distinct visitor_hash) as visitors from sellerpiece_r335_20261027_private.platform_events where kind='page_view' and occurred_at>=a and occurred_at<b group by 1)x),
 'registrationTrend',(select coalesce(jsonb_agg(x order by x.bucket),'[]') from (select date_trunc(p_grain,created_at at time zone p_timezone)::date as bucket,count(*) as registrations from auth.users where created_at>=a and created_at<b group by 1)x),
 'activeTrend',(select coalesce(jsonb_agg(x order by x.bucket),'[]') from (select date_trunc(p_grain,occurred_at at time zone p_timezone)::date as bucket,count(distinct user_id) as active from sellerpiece_r335_20261027_private.platform_events where kind='authenticated_activity' and occurred_at>=a and occurred_at<b group by 1)x),
 'conversionTrend',(select coalesce(jsonb_agg(x order by x.bucket),'[]') from (select date_trunc(p_grain,occurred_at at time zone p_timezone)::date as bucket,count(distinct visitor_hash) filter(where kind='page_view') as visitors,count(distinct visitor_hash) filter(where kind='signup') as signups from sellerpiece_r335_20261027_private.platform_events where kind in ('page_view','signup') and occurred_at>=a and occurred_at<b group by 1)x));
end $$;
create function sellerpiece_r335_20261027.platform_page(p_actor uuid,p_dataset text,p_offset integer default 0,p_query text default '',p_status text default '',p_start date default current_date-30,p_end date default current_date,p_timezone text default 'UTC') returns jsonb language plpgsql security definer set search_path='' as $$
declare rows jsonb;total bigint;a timestamptz;b timestamptz;
begin
 if not sellerpiece_r335_20261027_private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;
 if p_offset<0 or p_offset>100000 or length(p_query)>100 or p_end<p_start or p_end-p_start>366 or p_timezone not in ('UTC','Asia/Calcutta','America/New_York') then raise exception 'Invalid page';end if;
 a:=p_start::timestamp at time zone p_timezone;b:=(p_end+1)::timestamp at time zone p_timezone;
 if p_dataset='users' then
  select count(*) into total from sellerpiece_r335_20261027.account_profiles a where (p_query='' or a.user_id::text ilike '%'||p_query||'%' or a.full_name ilike '%'||p_query||'%') and (p_status='' or a.approval=p_status);
  select coalesce(jsonb_agg(x),'[]') into rows from (select a.user_id,a.created_at,a.approval,a.full_name,(select last_seen from sellerpiece_r335_20261027_private.platform_activity s where s.user_id=a.user_id) as last_activity,(select count(*) from sellerpiece_r335_20261027.memberships m where m.user_id=a.user_id) as organization_count,(select coalesce(jsonb_agg(m),'[]') from (select m.tenant_id,m.role from sellerpiece_r335_20261027.memberships m where m.user_id=a.user_id order by m.tenant_id limit 10)m) as memberships,exists(select 1 from sellerpiece_r335_20261027.memberships m join sellerpiece_r335_20261027_private.credentials c on c.tenant_id=m.tenant_id where m.user_id=a.user_id and c.provider='sp') as stored_amazon_connection from sellerpiece_r335_20261027.account_profiles a where (p_query='' or a.user_id::text ilike '%'||p_query||'%' or a.full_name ilike '%'||p_query||'%') and (p_status='' or a.approval=p_status) order by a.created_at desc,a.user_id offset p_offset limit 50)x;
 elsif p_dataset='organizations' then
  select count(*) into total from sellerpiece_r335_20261027.tenants t where p_query='' or t.id::text ilike '%'||p_query||'%' or t.name ilike '%'||p_query||'%';
  select coalesce(jsonb_agg(x),'[]') into rows from (select t.id,t.name,t.created_at,(select count(*) from sellerpiece_r335_20261027.memberships m where m.tenant_id=t.id) as members,exists(select 1 from sellerpiece_r335_20261027_private.credentials c where c.tenant_id=t.id and provider='sp') as stored_connection from sellerpiece_r335_20261027.tenants t where p_query='' or t.id::text ilike '%'||p_query||'%' or t.name ilike '%'||p_query||'%' order by t.created_at desc,t.id offset p_offset limit 50)x;
 elsif p_dataset='jobs' then
  select count(*) into total from sellerpiece_r335_20261027.listing_bulk_jobs j where j.updated_at>=a and j.updated_at<b and (p_status='' or j.status=p_status) and (p_query='' or j.id::text ilike '%'||p_query||'%');
  select coalesce(jsonb_agg(x),'[]') into rows from (select j.id,j.tenant_id,j.status,j.updated_at,j.data->>'marketplace' as marketplace,jsonb_array_length(j.data->'rows') as rows,j.data->'counts' as counts,(j.data->>'error') is not null as has_error,j.data->>'validationCursor' as progress from sellerpiece_r335_20261027.listing_bulk_jobs j where j.updated_at>=a and j.updated_at<b and (p_status='' or j.status=p_status) and (p_query='' or j.id::text ilike '%'||p_query||'%') order by j.updated_at desc,j.id offset p_offset limit 50)x;
 elsif p_dataset in ('events','logins') then
  select count(*) into total from sellerpiece_r335_20261027_private.platform_events e where occurred_at>=a and occurred_at<b and (p_dataset<>'logins' or kind in ('login_success','login_failure')) and (p_status='' or e.severity=p_status) and (p_query='' or e.category ilike '%'||p_query||'%' or e.route ilike '%'||p_query||'%');
  select coalesce(jsonb_agg(x),'[]') into rows from (select id,occurred_at,surface,kind,user_id,route,severity,category,request_id,duration_ms,resolved from sellerpiece_r335_20261027_private.platform_events e where occurred_at>=a and occurred_at<b and (p_dataset<>'logins' or kind in ('login_success','login_failure')) and (p_status='' or e.severity=p_status) and (p_query='' or e.category ilike '%'||p_query||'%' or e.route ilike '%'||p_query||'%') order by occurred_at desc,id offset p_offset limit 50)x;
 elsif p_dataset='audit' then
  select count(*) into total from sellerpiece_r335_20261027_private.platform_admin_audit where created_at>=a and created_at<b;
  select coalesce(jsonb_agg(x),'[]') into rows from (select * from sellerpiece_r335_20261027_private.platform_admin_audit where created_at>=a and created_at<b order by created_at desc,id offset p_offset limit 50)x;
 elsif p_dataset='providers' then
  select count(*) into total from sellerpiece_r335_20261027_private.platform_providers;
  select coalesce(jsonb_agg(x),'[]') into rows from (select id,settings,key_id,updated_at,verified_at,http_status,latency_ms,(ciphertext is not null) as configured from sellerpiece_r335_20261027_private.platform_providers order by id offset p_offset limit 50)x;
 elsif p_dataset='exports' then
  select count(*) into total from sellerpiece_r335_20261027_private.platform_exports where created_at>=a and created_at<b;
  select coalesce(jsonb_agg(x),'[]') into rows from (select * from sellerpiece_r335_20261027_private.platform_exports where created_at>=a and created_at<b order by created_at desc,id offset p_offset limit 50)x;
 elsif p_dataset='amazon' then
  select count(*) into total from sellerpiece_r335_20261027.sync_jobs where created_at>=a and created_at<b;
  select coalesce(jsonb_agg(x),'[]') into rows from (select id,tenant_id,provider,status,started_at,finished_at,created_at,error_code is not null as has_error from sellerpiece_r335_20261027.sync_jobs where created_at>=a and created_at<b order by created_at desc,id offset p_offset limit 50)x;
 elsif p_dataset='pages' then
  select count(distinct route) into total from sellerpiece_r335_20261027_private.platform_events where kind='page_view' and occurred_at>=a and occurred_at<b;
  select coalesce(jsonb_agg(x),'[]') into rows from (select e.route,count(*) as views,count(distinct e.visitor_hash) as visitors,count(*) filter(where e.session_hash is not null and not exists(select 1 from sellerpiece_r335_20261027_private.platform_events prior where prior.kind='page_view' and prior.session_hash=e.session_hash and (prior.occurred_at,prior.id)<(e.occurred_at,e.id))) as landings from sellerpiece_r335_20261027_private.platform_events e where e.kind='page_view' and e.occurred_at>=a and e.occurred_at<b group by e.route order by views desc,route offset p_offset limit 50)x;
 elsif p_dataset='referrals' then
  select count(distinct coalesce(referrer_host,'Direct / unavailable')) into total from sellerpiece_r335_20261027_private.platform_events where kind='page_view' and occurred_at>=a and occurred_at<b;
  select coalesce(jsonb_agg(x),'[]') into rows from (select coalesce(referrer_host,'Direct / unavailable') as source,count(*) as views,count(distinct visitor_hash) as visitors from sellerpiece_r335_20261027_private.platform_events where kind='page_view' and occurred_at>=a and occurred_at<b group by 1 order by views desc,source offset p_offset limit 50)x;
 else raise exception 'Unsupported platform dataset';end if;
 return jsonb_build_object('items',rows,'total',total,'pageSize',50,'offset',p_offset);
end $$;
create function sellerpiece_r335_20261027.platform_provider_save(p_actor uuid,p_id text,p_settings jsonb,p_ciphertext text default null,p_key_id text default null,p_revoke boolean default false) returns void language plpgsql security definer set search_path='' as $$
begin
 if not sellerpiece_r335_20261027_private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;
 insert into sellerpiece_r335_20261027_private.platform_providers(id,settings,ciphertext,key_id) values(p_id,p_settings,case when p_revoke then null else p_ciphertext end,case when p_revoke then null else p_key_id end)
 on conflict(id) do update set settings=excluded.settings,ciphertext=case when p_revoke then null else coalesce(p_ciphertext,sellerpiece_r335_20261027_private.platform_providers.ciphertext) end,key_id=case when p_revoke then null else coalesce(p_key_id,sellerpiece_r335_20261027_private.platform_providers.key_id) end,verified_at=case when p_revoke or p_ciphertext is not null then null else sellerpiece_r335_20261027_private.platform_providers.verified_at end,http_status=case when p_revoke or p_ciphertext is not null then null else sellerpiece_r335_20261027_private.platform_providers.http_status end,updated_at=now();
 insert into sellerpiece_r335_20261027_private.platform_admin_audit(actor_id,action,target,details) values(p_actor,'provider_configuration',p_id,jsonb_build_object('credentialChanged',p_ciphertext is not null,'revoked',p_revoke,'enabled',p_settings->'enabled'));
end $$;
create function sellerpiece_r335_20261027.platform_provider_secret(p_actor uuid,p_id text) returns text language plpgsql security definer set search_path='' as $$begin if not sellerpiece_r335_20261027_private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;return(select ciphertext from sellerpiece_r335_20261027_private.platform_providers where id=p_id);end $$;
create function sellerpiece_r335_20261027.platform_provider_observation(p_actor uuid,p_id text,p_status integer,p_latency integer) returns void language plpgsql security definer set search_path='' as $$begin if not sellerpiece_r335_20261027_private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;update sellerpiece_r335_20261027_private.platform_providers set verified_at=case when p_status between 200 and 299 then now() end,http_status=p_status,latency_ms=p_latency where id=p_id;insert into sellerpiece_r335_20261027_private.platform_admin_audit(actor_id,action,target,details) values(p_actor,'provider_connection_check',p_id,jsonb_build_object('httpStatus',p_status,'latencyMs',p_latency));end $$;
create function sellerpiece_r335_20261027.platform_account_action(p_actor uuid,p_target uuid,p_action text) returns void language plpgsql security definer set search_path='' as $$begin
 if not sellerpiece_r335_20261027_private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;
 if p_target=p_actor or exists(select 1 from sellerpiece_r335_20261027_private.platform_owners where user_id=p_target) or p_action not in ('suspend','restore') then raise exception 'Account action is not allowed';end if;
 update sellerpiece_r335_20261027.account_profiles set approval=case when p_action='suspend' then 'suspended' else 'approved' end,updated_at=now() where user_id=p_target;
 if not found then raise exception 'Account unavailable';end if;
 insert into sellerpiece_r335_20261027_private.platform_admin_audit(actor_id,action,target) values(p_actor,'account_'||p_action,p_target::text);
end $$;
create function sellerpiece_r335_20261027.platform_resolve_event(p_actor uuid,p_id uuid) returns void language plpgsql security definer set search_path='' as $$begin if not sellerpiece_r335_20261027_private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;update sellerpiece_r335_20261027_private.platform_events set resolved=true where id=p_id;insert into sellerpiece_r335_20261027_private.platform_admin_audit(actor_id,action,target) values(p_actor,'event_resolved',p_id::text);end $$;
create function sellerpiece_r335_20261027.platform_export_record(p_actor uuid,p_format text,p_start date,p_end date,p_timezone text,p_rows integer) returns void language plpgsql security definer set search_path='' as $$begin if not sellerpiece_r335_20261027_private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;insert into sellerpiece_r335_20261027_private.platform_exports(actor_id,format,date_start,date_end,timezone,rows) values(p_actor,p_format,p_start,p_end,p_timezone,p_rows);insert into sellerpiece_r335_20261027_private.platform_admin_audit(actor_id,action,target,details) values(p_actor,'operational_export',p_format,jsonb_build_object('start',p_start,'end',p_end,'rows',p_rows));end $$;
create function sellerpiece_r335_20261027.platform_retention_preview(p_actor uuid) returns jsonb language plpgsql security definer set search_path='' as $$begin if not sellerpiece_r335_20261027_private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;return jsonb_build_object('dryRun',true,'operationalEventsOver30Days',(select count(*) from sellerpiece_r335_20261027_private.platform_events where kind not in ('page_view','signup') and occurred_at<now()-interval '30 days'),'visitorEventsOver90Days',(select count(*) from sellerpiece_r335_20261027_private.platform_events where kind in ('page_view','signup') and occurred_at<now()-interval '90 days'),'resolvedOriginalFilesOver90Days',(select count(*) from sellerpiece_r335_20261027.listing_bulk_files f join sellerpiece_r335_20261027.listing_bulk_jobs j on j.tenant_id=f.tenant_id and j.id=f.id where f.created_at<now()-interval '90 days' and j.status='completed' and j.data->>'feedId' is not null),'automaticDeletionEnabled',false);end $$;
do $$declare r record;begin
 for r in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where (n.nspname='sellerpiece_r335_20261027' and p.proname in ('platform_session_active','platform_owner_status','record_platform_event','record_api_window','platform_snapshot','platform_page','platform_provider_save','platform_provider_secret','platform_provider_observation','platform_account_action','platform_resolve_event','platform_export_record','platform_retention_preview')) or (n.nspname='sellerpiece_r335_20261027_private' and p.proname='platform_owner') loop
 execute format('revoke all on function %s from public,anon,authenticated',r.signature);execute format('grant execute on function %s to service_role',r.signature);
 end loop;
end $$;
commit;

-- Source 20261015133935_ai_research_engine.sql
begin;
create table sellerpiece_r335_20261027_private.ai_policy(id boolean primary key default true check(id),enabled boolean not null default false,daily_cost_micro bigint not null default 100000 check(daily_cost_micro between 0 and 100000000),test_cost_micro bigint not null default 10000 check(test_cost_micro between 0 and 1000000),test_requests integer not null default 3 check(test_requests between 0 and 30),updated_at timestamptz not null default now());
insert into sellerpiece_r335_20261027_private.ai_policy(id) values(true);
create table sellerpiece_r335_20261027_private.ai_workspace_limits(tenant_id uuid primary key references sellerpiece_r335_20261027.tenants(id),enabled boolean not null default false,daily_requests integer not null check(daily_requests between 1 and 10000),daily_tokens integer not null check(daily_tokens between 1 and 100000000),daily_cost_micro bigint not null check(daily_cost_micro between 1 and 100000000),concurrency integer not null check(concurrency between 1 and 5),updated_at timestamptz not null default now());
create table sellerpiece_r335_20261027_private.ai_provider_state(provider text primary key check(provider in ('nvidia','groq')),failures integer not null default 0,cooldown_until timestamptz,model text,checked_at timestamptz,last_category text,last_latency_ms integer);
create table sellerpiece_r335_20261027_private.ai_requests(
 id uuid primary key,tenant_id uuid references sellerpiece_r335_20261027.tenants(id),actor_id uuid not null references sellerpiece_r335_20261027.account_profiles(user_id),provider text not null check(provider in ('nvidia','groq')),model text not null,task text not null,
 content_hash text not null check(length(content_hash)=64),prompt_version text not null,status text not null check(status in ('reserved','sending','succeeded','failed','uncertain')),
 input_reserved integer not null check(input_reserved>=0),output_reserved integer not null check(output_reserved>=0),cost_reserved_micro bigint not null check(cost_reserved_micro>=0),provider_config_at timestamptz not null,input_price numeric not null default 0,output_price numeric not null default 0,charged_tokens integer not null,cost_charged_micro bigint not null,
 input_tokens integer,output_tokens integer,latency_ms integer,error_category text,result jsonb,created_at timestamptz not null default now(),sent_at timestamptz,finished_at timestamptz,expires_at timestamptz not null default now()+interval '90 seconds',check(result is null or octet_length(result::text)<=131072)
);
create index ai_requests_tenant_time on sellerpiece_r335_20261027_private.ai_requests(tenant_id,created_at desc,id);
create index ai_requests_provider_time on sellerpiece_r335_20261027_private.ai_requests(provider,created_at desc);
create index ai_requests_actor on sellerpiece_r335_20261027_private.ai_requests(actor_id,created_at desc);
create index ai_requests_cache on sellerpiece_r335_20261027_private.ai_requests(tenant_id,provider,model,content_hash,created_at desc) where status='succeeded';
create index ai_requests_pending on sellerpiece_r335_20261027_private.ai_requests(expires_at) where status in ('reserved','sending');
do $$declare t text;begin foreach t in array array['ai_policy','ai_workspace_limits','ai_provider_state','ai_requests'] loop
 execute format('alter table sellerpiece_r335_20261027_private.%I enable row level security',t);execute format('revoke all on sellerpiece_r335_20261027_private.%I from public,anon,authenticated',t);execute format('grant all on sellerpiece_r335_20261027_private.%I to service_role',t);execute format('create policy service_access on sellerpiece_r335_20261027_private.%I to service_role using(true) with check(true)',t);
end loop;end $$;

create table sellerpiece_r335_20261027.research_products(tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id),id uuid not null,revision bigint not null default 1,name text not null,marketplace text not null check(marketplace in ('IN','US')),data jsonb not null,tags text[] not null default '{}',archived boolean not null default false,updated_at timestamptz not null default now(),primary key(tenant_id,id),check(octet_length(data::text)<=32768),check(cardinality(tags)<=20));
create table sellerpiece_r335_20261027.research_groups(tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id),id uuid not null default gen_random_uuid(),name text not null,tags text[] not null default '{}',updated_at timestamptz not null default now(),primary key(tenant_id,id),unique(tenant_id,name),check(length(name) between 1 and 100));
create table sellerpiece_r335_20261027.research_sessions(tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id),id uuid not null,product_id uuid,task text not null check(task in ('keywords','vision')),input_data jsonb not null,result_data jsonb not null,model text not null,prompt_version text not null,archived boolean not null default false,updated_at timestamptz not null default now(),primary key(tenant_id,id),foreign key(tenant_id,product_id) references sellerpiece_r335_20261027.research_products(tenant_id,id),check(octet_length(input_data::text)<=32768),check(octet_length(result_data::text)<=131072));
create table sellerpiece_r335_20261027.research_keywords(tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id),id uuid not null default gen_random_uuid(),session_id uuid,group_id uuid,phrase text not null,normalized text generated always as(lower(btrim(phrase))) stored,kind text not null default 'secondary' check(kind in ('primary','secondary','long_tail')),intent text not null default '',explanation text not null default '',evidence jsonb not null default '[]',decision text not null default 'suggested' check(decision in ('suggested','approved','rejected')),tags text[] not null default '{}',updated_at timestamptz not null default now(),primary key(tenant_id,id),foreign key(tenant_id,session_id) references sellerpiece_r335_20261027.research_sessions(tenant_id,id) on delete cascade,foreign key(tenant_id,group_id) references sellerpiece_r335_20261027.research_groups(tenant_id,id),unique nulls not distinct(tenant_id,session_id,normalized),check(length(phrase) between 1 and 120),check(cardinality(tags)<=20));
create table sellerpiece_r335_20261027.research_history(tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id),id uuid not null default gen_random_uuid(),actor_id uuid not null references sellerpiece_r335_20261027.account_profiles(user_id),action text not null,target_id uuid not null,details jsonb not null default '{}',created_at timestamptz not null default now(),primary key(tenant_id,id),check(octet_length(details::text)<=2000));
do $$declare t text;begin foreach t in array array['research_products','research_groups','research_sessions','research_keywords','research_history'] loop
 execute format('alter table sellerpiece_r335_20261027.%I enable row level security',t);execute format('grant select on sellerpiece_r335_20261027.%I to authenticated',t);execute format('revoke insert,update,delete on sellerpiece_r335_20261027.%I from anon,authenticated',t);execute format('grant all on sellerpiece_r335_20261027.%I to service_role',t);
 execute format('create policy tenant_read on sellerpiece_r335_20261027.%I for select to authenticated using(sellerpiece_r335_20261027_private.active_seller_session() and exists(select 1 from sellerpiece_r335_20261027.memberships m join sellerpiece_r335_20261027.account_profiles a on a.user_id=m.user_id where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and a.approval=''approved''))',t,t);
 execute format('create index %I on sellerpiece_r335_20261027.%I(tenant_id,%I desc,id)',t||'_page',t,case when t='research_history' then 'created_at' else 'updated_at' end);
end loop;end $$;
create index research_keywords_decision on sellerpiece_r335_20261027.research_keywords(tenant_id,decision,updated_at desc);
create index research_keywords_session on sellerpiece_r335_20261027.research_keywords(tenant_id,session_id);
create index research_keywords_group on sellerpiece_r335_20261027.research_keywords(tenant_id,group_id);
create index research_sessions_product on sellerpiece_r335_20261027.research_sessions(tenant_id,product_id);
create index research_history_actor on sellerpiece_r335_20261027.research_history(actor_id,created_at desc);
alter table sellerpiece_r335_20261027.research_keywords add column origin text not null default 'ai_suggestion' check(origin in ('ai_suggestion','seller_supplied','seller_edited'));

-- Credential configuration stays exclusively in the existing sellerpiece_r335_20261027_private.platform_providers table.
create function sellerpiece_r335_20261027.ai_configuration(p_actor uuid,p_tenant uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$begin
 if (p_tenant is null and not sellerpiece_r335_20261027_private.platform_owner(p_actor)) or (p_tenant is not null and not sellerpiece_r335_20261027_private.listing_writer(p_actor,p_tenant)) then raise exception 'AI authorization required';end if;
 return jsonb_build_object('policy',(select to_jsonb(p) from sellerpiece_r335_20261027_private.ai_policy p),'limits',(select to_jsonb(l) from sellerpiece_r335_20261027_private.ai_workspace_limits l where tenant_id=p_tenant),'providers',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'settings',p.settings,'ciphertext',p.ciphertext,'keyId',p.key_id,'updatedAt',p.updated_at,'state',to_jsonb(s))),'[]') from sellerpiece_r335_20261027_private.platform_providers p left join sellerpiece_r335_20261027_private.ai_provider_state s on s.provider=p.id));
end $$;
create function sellerpiece_r335_20261027.ai_set_limits(p_actor uuid,p_tenant uuid,p_data jsonb) returns void language plpgsql security definer set search_path='' as $$begin
 if not sellerpiece_r335_20261027_private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;
 if p_tenant is null then update sellerpiece_r335_20261027_private.ai_policy set enabled=(p_data->>'enabled')::boolean,daily_cost_micro=(p_data->>'dailyCostMicro')::bigint,test_cost_micro=(p_data->>'testCostMicro')::bigint,test_requests=(p_data->>'testRequests')::integer,updated_at=now();
 else insert into sellerpiece_r335_20261027_private.ai_workspace_limits(tenant_id,enabled,daily_requests,daily_tokens,daily_cost_micro,concurrency) values(p_tenant,(p_data->>'enabled')::boolean,(p_data->>'dailyRequests')::integer,(p_data->>'dailyTokens')::integer,(p_data->>'dailyCostMicro')::bigint,(p_data->>'concurrency')::integer) on conflict(tenant_id) do update set enabled=excluded.enabled,daily_requests=excluded.daily_requests,daily_tokens=excluded.daily_tokens,daily_cost_micro=excluded.daily_cost_micro,concurrency=excluded.concurrency,updated_at=now();end if;
 insert into sellerpiece_r335_20261027_private.platform_admin_audit(actor_id,action,target,details) values(p_actor,'ai_limits',coalesce(p_tenant::text,'platform'),p_data);
end $$;
create function sellerpiece_r335_20261027.ai_reserve(p_actor uuid,p_tenant uuid,p_id uuid,p_provider text,p_model text,p_task text,p_hash text,p_prompt text,p_input integer,p_output integer,p_cost bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare r sellerpiece_r335_20261027_private.ai_requests;l sellerpiece_r335_20261027_private.ai_workspace_limits;policy sellerpiece_r335_20261027_private.ai_policy;settings jsonb;today timestamptz:=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';begin
 perform pg_advisory_xact_lock(81304531);
 if (p_tenant is null and (not sellerpiece_r335_20261027_private.platform_owner(p_actor) or p_task not in ('test_text','test_vision'))) or (p_tenant is not null and (not sellerpiece_r335_20261027_private.listing_writer(p_actor,p_tenant) or p_task not in ('keywords','vision','listing_copy','analysis','assistant'))) then raise exception 'AI authorization required';end if;
 update sellerpiece_r335_20261027_private.ai_requests set status='failed',charged_tokens=0,cost_charged_micro=0,error_category='expired_before_send',finished_at=now() where status='reserved' and expires_at<now();
 update sellerpiece_r335_20261027_private.ai_requests set status='uncertain',error_category='expired_after_send',finished_at=now() where status='sending' and expires_at<now();
 select * into r from sellerpiece_r335_20261027_private.ai_requests where id=p_id;
 if found then
  if r.actor_id<>p_actor or r.tenant_id is distinct from p_tenant or r.content_hash<>p_hash then raise exception 'Idempotency key belongs to another request';end if;
  return jsonb_build_object('kind',r.status,'requestId',r.id,'result',r.result,'category',r.error_category);
 end if;
 if p_tenant is not null then
  select * into r from sellerpiece_r335_20261027_private.ai_requests where tenant_id=p_tenant and provider=p_provider and model=p_model and task=p_task and content_hash=p_hash and prompt_version=p_prompt and (status in ('reserved','sending','uncertain') or (status='succeeded' and created_at>now()-interval '30 days')) order by created_at desc limit 1;
  if found then return jsonb_build_object('kind',case when r.status='succeeded' then 'cached' else r.status end,'requestId',r.id,'result',r.result);end if;
 end if;
 select * into policy from sellerpiece_r335_20261027_private.ai_policy;select p.settings into settings from sellerpiece_r335_20261027_private.platform_providers p where p.id=p_provider and p.ciphertext is not null;
 if not policy.enabled or settings is null or settings->>'model'<>p_model then raise exception 'AI is disabled or provider configuration changed';end if;
 if p_tenant is not null and coalesce((settings->>'enabled')::boolean,false)=false then raise exception 'Provider is disabled';end if;
 if settings->>'currency'<>'USD' or settings->>'estimatedInputPricePerMillion' is null or settings->>'estimatedOutputPricePerMillion' is null or coalesce(settings->>'pricingSource','')='' then raise exception 'Verified USD pricing must be configured before inference';end if;
 if p_input<1 or p_output<1 or p_input+p_output>131072 or p_cost<0 or p_output>coalesce((settings->>'maxRequestTokens')::integer,4096) then raise exception 'Invalid token reservation';end if;
 if p_cost<>ceil(p_input*(settings->>'estimatedInputPricePerMillion')::numeric+p_output*(settings->>'estimatedOutputPricePerMillion')::numeric)::bigint then raise exception 'Cost reservation does not match saved pricing';end if;
 if exists(select 1 from sellerpiece_r335_20261027_private.ai_provider_state s where provider=p_provider and cooldown_until>now()) then raise exception 'Provider circuit is cooling down';end if;
 if (select coalesce(sum(charged_tokens),0)+p_input+p_output from sellerpiece_r335_20261027_private.ai_requests where provider=p_provider and created_at>=today)>coalesce((settings->>'dailyTokenLimit')::integer,0) then raise exception 'Provider daily token quota exceeded';end if;
 if (select count(*) from sellerpiece_r335_20261027_private.ai_requests where provider=p_provider and status in ('reserved','sending'))>=2 then raise exception 'Provider concurrency limit reached';end if;
 if (select coalesce(sum(cost_charged_micro),0)+p_cost from sellerpiece_r335_20261027_private.ai_requests where created_at>=today)>policy.daily_cost_micro then raise exception 'Platform daily spending limit exceeded';end if;
 if p_tenant is null then
  if (select count(*) from sellerpiece_r335_20261027_private.ai_requests where tenant_id is null and created_at>=today)>=policy.test_requests or (select coalesce(sum(cost_charged_micro),0)+p_cost from sellerpiece_r335_20261027_private.ai_requests where tenant_id is null and created_at>=today)>policy.test_cost_micro then raise exception 'Owner test allowance exceeded';end if;
 else
  select * into l from sellerpiece_r335_20261027_private.ai_workspace_limits where tenant_id=p_tenant;
  if not found or not l.enabled then raise exception 'Workspace AI allowance is not enabled';end if;
  if (select count(*) from sellerpiece_r335_20261027_private.ai_requests where tenant_id=p_tenant and created_at>=today)>=l.daily_requests or (select coalesce(sum(charged_tokens),0)+p_input+p_output from sellerpiece_r335_20261027_private.ai_requests where tenant_id=p_tenant and created_at>=today)>l.daily_tokens or (select coalesce(sum(cost_charged_micro),0)+p_cost from sellerpiece_r335_20261027_private.ai_requests where tenant_id=p_tenant and created_at>=today)>l.daily_cost_micro then raise exception 'Workspace daily allowance exceeded';end if;
  if (select count(*) from sellerpiece_r335_20261027_private.ai_requests where tenant_id=p_tenant and status in ('reserved','sending'))>=l.concurrency then raise exception 'Workspace concurrency limit reached';end if;
 end if;
 insert into sellerpiece_r335_20261027_private.ai_requests(id,tenant_id,actor_id,provider,model,task,content_hash,prompt_version,status,input_reserved,output_reserved,cost_reserved_micro,provider_config_at,input_price,output_price,charged_tokens,cost_charged_micro) values(p_id,p_tenant,p_actor,p_provider,p_model,p_task,p_hash,p_prompt,'reserved',p_input,p_output,p_cost,(select updated_at from sellerpiece_r335_20261027_private.platform_providers where id=p_provider),(settings->>'estimatedInputPricePerMillion')::numeric,(settings->>'estimatedOutputPricePerMillion')::numeric,p_input+p_output,p_cost) returning * into r;
 return jsonb_build_object('kind','created','requestId',r.id);
end $$;
create function sellerpiece_r335_20261027.ai_mark_sent(p_actor uuid,p_id uuid) returns boolean language plpgsql security definer set search_path='' as $$begin
 update sellerpiece_r335_20261027_private.ai_requests r set status='sending',sent_at=now() where r.id=p_id and r.actor_id=p_actor and r.status='reserved' and r.expires_at>now() and (select enabled from sellerpiece_r335_20261027_private.ai_policy) and exists(select 1 from sellerpiece_r335_20261027_private.platform_providers p where p.id=r.provider and p.ciphertext is not null and p.settings->>'model'=r.model and p.updated_at=r.provider_config_at and (r.tenant_id is null or coalesce((p.settings->>'enabled')::boolean,false))) and ((r.tenant_id is null and sellerpiece_r335_20261027_private.platform_owner(p_actor)) or (sellerpiece_r335_20261027_private.listing_writer(p_actor,r.tenant_id) and exists(select 1 from sellerpiece_r335_20261027_private.ai_workspace_limits l where l.tenant_id=r.tenant_id and l.enabled)));return found;
end $$;
create function sellerpiece_r335_20261027.ai_finish(p_actor uuid,p_id uuid,p_status text,p_result jsonb,p_input integer,p_output integer,p_latency integer,p_category text,p_ambiguous boolean,p_retry integer default 0) returns void language plpgsql security definer set search_path='' as $$
declare r sellerpiece_r335_20261027_private.ai_requests;s jsonb;cost bigint;begin
 select * into strict r from sellerpiece_r335_20261027_private.ai_requests where id=p_id and actor_id=p_actor for update;
 if (p_status='succeeded' and p_result is null) or p_input<0 or p_output<0 or p_latency<0 or length(p_category)>80 then raise exception 'Invalid completion metadata';end if;
 if r.status not in ('sending','reserved') or p_status not in ('succeeded','failed') then raise exception 'AI request cannot be finalized';end if;
 select settings into s from sellerpiece_r335_20261027_private.platform_providers where id=r.provider;
 -- Unknown usage/outcomes keep the full conservative reservation; never invent observed usage.
 cost:=case when p_status='failed' and not p_ambiguous then 0 when p_input is not null and p_output is not null then ceil(p_input*r.input_price+p_output*r.output_price)::bigint else r.cost_reserved_micro end;
 update sellerpiece_r335_20261027_private.ai_requests set status=case when p_ambiguous then 'uncertain' else p_status end,result=case when p_status='succeeded' then p_result end,input_tokens=p_input,output_tokens=p_output,latency_ms=p_latency,error_category=p_category,finished_at=now(),charged_tokens=case when p_status='failed' and not p_ambiguous then 0 when p_input is not null and p_output is not null then p_input+p_output else r.charged_tokens end,cost_charged_micro=cost where id=p_id;
 insert into sellerpiece_r335_20261027_private.ai_provider_state(provider,failures,cooldown_until,last_category,last_latency_ms) values(r.provider,case when p_status='failed' then 1 else 0 end,case when p_category='rate_limited' then now()+make_interval(secs=>greatest(60,least(p_retry,3600))) end,p_category,p_latency)
 on conflict(provider) do update set failures=case when p_status='succeeded' then 0 else sellerpiece_r335_20261027_private.ai_provider_state.failures+1 end,cooldown_until=case when p_category='rate_limited' or (p_status='failed' and sellerpiece_r335_20261027_private.ai_provider_state.failures>=2) then now()+make_interval(secs=>greatest(60,least(p_retry,3600))) else sellerpiece_r335_20261027_private.ai_provider_state.cooldown_until end,last_category=p_category,last_latency_ms=p_latency;
end $$;

create function sellerpiece_r335_20261027.save_research_product(p_actor uuid,p_tenant uuid,p_id uuid,p_revision bigint,p_name text,p_market text,p_data jsonb,p_tags text[]) returns jsonb language plpgsql security invoker set search_path='' as $$declare r sellerpiece_r335_20261027.research_products;begin
 if not sellerpiece_r335_20261027_private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 if p_revision=0 then insert into sellerpiece_r335_20261027.research_products(tenant_id,id,name,marketplace,data,tags) values(p_tenant,p_id,p_name,p_market,p_data,p_tags) returning * into r;
 else update sellerpiece_r335_20261027.research_products set revision=revision+1,name=p_name,marketplace=p_market,data=p_data,tags=p_tags,updated_at=now() where tenant_id=p_tenant and id=p_id and revision=p_revision returning * into r;if not found then raise exception 'Research product changed or unavailable';end if;end if;
 insert into sellerpiece_r335_20261027.research_history(tenant_id,actor_id,action,target_id) values(p_tenant,p_actor,'product_saved',p_id);return to_jsonb(r);
end $$;
create function sellerpiece_r335_20261027.materialize_research(p_actor uuid,p_tenant uuid,p_request uuid,p_product uuid,p_input jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare r sellerpiece_r335_20261027_private.ai_requests;k jsonb;g uuid;begin
 if not sellerpiece_r335_20261027_private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 select * into strict r from sellerpiece_r335_20261027_private.ai_requests where id=p_request and tenant_id=p_tenant and status='succeeded' and task in ('keywords','vision');
 if exists(select 1 from sellerpiece_r335_20261027.research_sessions where tenant_id=p_tenant and id=p_request) then return p_request;end if;
 insert into sellerpiece_r335_20261027.research_sessions(tenant_id,id,product_id,task,input_data,result_data,model,prompt_version) values(p_tenant,p_request,p_product,r.task,p_input,r.result,r.model,r.prompt_version);
 if r.task='keywords' then for k in select value from jsonb_array_elements(r.result->'keywords') loop
  insert into sellerpiece_r335_20261027.research_groups(tenant_id,name) values(p_tenant,k->>'cluster') on conflict(tenant_id,name) do update set updated_at=now() returning id into g;
  insert into sellerpiece_r335_20261027.research_keywords(tenant_id,session_id,group_id,phrase,kind,intent,explanation,evidence) values(p_tenant,p_request,g,k->>'phrase',k->>'kind',k->>'intent',k->>'explanation',k->'facts') on conflict do nothing;
 end loop;end if;
 insert into sellerpiece_r335_20261027.research_history(tenant_id,actor_id,action,target_id,details) values(p_tenant,p_actor,'research_generated',p_request,jsonb_build_object('task',r.task,'model',r.model));return p_request;
end $$;
create function sellerpiece_r335_20261027.review_research_keyword(p_actor uuid,p_tenant uuid,p_id uuid,p_phrase text,p_decision text,p_tags text[],p_group uuid default null,p_update_group boolean default false) returns void language plpgsql security invoker set search_path='' as $$begin
 if not sellerpiece_r335_20261027_private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 update sellerpiece_r335_20261027.research_keywords set origin=case when phrase<>p_phrase then 'seller_edited' else origin end,phrase=p_phrase,decision=p_decision,tags=p_tags,group_id=case when p_update_group then p_group else group_id end,updated_at=now() where tenant_id=p_tenant and id=p_id;if not found then raise exception 'Keyword unavailable';end if;
 insert into sellerpiece_r335_20261027.research_history(tenant_id,actor_id,action,target_id,details) values(p_tenant,p_actor,'keyword_reviewed',p_id,jsonb_build_object('decision',p_decision));
end $$;
create function sellerpiece_r335_20261027.save_manual_research_keyword(p_actor uuid,p_tenant uuid,p_phrase text,p_tags text[],p_group uuid default null) returns uuid language plpgsql security invoker set search_path='' as $$declare target uuid;begin
 if not sellerpiece_r335_20261027_private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 insert into sellerpiece_r335_20261027.research_keywords(tenant_id,phrase,decision,tags,group_id,origin) values(p_tenant,p_phrase,'approved',p_tags,p_group,'seller_supplied') on conflict(tenant_id,session_id,normalized) do update set tags=excluded.tags,group_id=excluded.group_id,updated_at=now() returning id into target;
 insert into sellerpiece_r335_20261027.research_history(tenant_id,actor_id,action,target_id) values(p_tenant,p_actor,'manual_keyword_saved',target);return target;
end $$;
create function sellerpiece_r335_20261027.save_research_group(p_actor uuid,p_tenant uuid,p_name text,p_tags text[]) returns uuid language plpgsql security invoker set search_path='' as $$declare target uuid;begin
 if not sellerpiece_r335_20261027_private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 insert into sellerpiece_r335_20261027.research_groups(tenant_id,name,tags) values(p_tenant,p_name,p_tags) on conflict(tenant_id,name) do update set tags=excluded.tags,updated_at=now() returning id into target;
 insert into sellerpiece_r335_20261027.research_history(tenant_id,actor_id,action,target_id) values(p_tenant,p_actor,'group_saved',target);return target;
end $$;
create function sellerpiece_r335_20261027.archive_research(p_actor uuid,p_tenant uuid,p_id uuid,p_kind text) returns void language plpgsql security invoker set search_path='' as $$begin
 if not sellerpiece_r335_20261027_private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 if p_kind='products' then update sellerpiece_r335_20261027.research_products set archived=true,revision=revision+1,updated_at=now() where tenant_id=p_tenant and id=p_id;
 elsif p_kind='sessions' then update sellerpiece_r335_20261027.research_sessions set archived=true,updated_at=now() where tenant_id=p_tenant and id=p_id;
 else raise exception 'Unsupported archive type';end if;
 if not found then raise exception 'Research record unavailable';end if;
 insert into sellerpiece_r335_20261027.research_history(tenant_id,actor_id,action,target_id) values(p_tenant,p_actor,'archived_'||p_kind,p_id);
end $$;
create function sellerpiece_r335_20261027.ai_admin_usage(p_actor uuid,p_start date,p_end date,p_offset integer default 0) returns jsonb language plpgsql security definer set search_path='' as $$begin
 if not sellerpiece_r335_20261027_private.platform_owner(p_actor) or p_end<p_start or p_end-p_start>366 or p_offset<0 or p_offset>100000 then raise exception 'Invalid owner reporting request';end if;
 return jsonb_build_object('policy',(select to_jsonb(p) from sellerpiece_r335_20261027_private.ai_policy p),'workspaceLimits',(select coalesce(jsonb_agg(l),'[]') from (select * from sellerpiece_r335_20261027_private.ai_workspace_limits order by tenant_id offset p_offset limit 50)l),'requests',(select coalesce(jsonb_agg(x),'[]') from (select id,tenant_id,provider,model,task,status,input_tokens,output_tokens,latency_ms,error_category,cost_charged_micro,created_at from sellerpiece_r335_20261027_private.ai_requests where created_at>=p_start::timestamp at time zone 'UTC' and created_at<(p_end+1)::timestamp at time zone 'UTC' order by created_at desc,id offset p_offset limit 50)x),'total',(select count(*) from sellerpiece_r335_20261027_private.ai_requests where created_at>=p_start::timestamp at time zone 'UTC' and created_at<(p_end+1)::timestamp at time zone 'UTC'),'summary',(select coalesce(jsonb_agg(x),'[]') from (select provider,task,(created_at at time zone 'UTC')::date as day,count(*) as requests,count(*) filter(where status in ('failed','uncertain')) as errors,count(*) filter(where error_category='rate_limited') as rate_limits,sum(input_tokens) as input_tokens,sum(output_tokens) as output_tokens,round(avg(latency_ms)) as mean_latency_ms,sum(cost_charged_micro) as estimated_or_reserved_cost_micro,count(*) filter(where input_tokens is null or output_tokens is null) as unknown_usage from sellerpiece_r335_20261027_private.ai_requests where created_at>=p_start::timestamp at time zone 'UTC' and created_at<(p_end+1)::timestamp at time zone 'UTC' group by 1,2,3 order by 3 desc,1,2 limit 2202)x));
end $$;
create function sellerpiece_r335_20261027.ai_model_observation(p_actor uuid,p_provider text,p_model text,p_category text,p_latency integer) returns void language plpgsql security definer set search_path='' as $$begin
 if not sellerpiece_r335_20261027_private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;
 insert into sellerpiece_r335_20261027_private.ai_provider_state(provider,model,checked_at,last_category,last_latency_ms) values(p_provider,left(p_model,180),now(),left(p_category,80),p_latency) on conflict(provider) do update set model=excluded.model,checked_at=now(),last_category=excluded.last_category,last_latency_ms=excluded.last_latency_ms;
 insert into sellerpiece_r335_20261027_private.platform_admin_audit(actor_id,action,target,details) values(p_actor,'ai_model_check',p_provider,jsonb_build_object('model',left(p_model,180),'category',left(p_category,80)));
end $$;
create function sellerpiece_r335_20261027.ai_admin_totals(p_actor uuid,p_start date,p_end date,p_timezone text default 'UTC') returns jsonb language plpgsql security definer set search_path='' as $$begin
 if not sellerpiece_r335_20261027_private.platform_owner(p_actor) or p_end<p_start or p_end-p_start>366 or p_timezone not in ('UTC','Asia/Calcutta','America/New_York') then raise exception 'Invalid owner reporting request';end if;
 return(select jsonb_build_object('inferenceRequests',count(*),'inferenceErrors',count(*) filter(where status in ('failed','uncertain')),'rateLimits',count(*) filter(where error_category='rate_limited'),'inputTokens',sum(input_tokens),'outputTokens',sum(output_tokens),'estimatedOrReservedCostMicroUSD',sum(cost_charged_micro),'unknownUsageRequests',count(*) filter(where input_tokens is null or output_tokens is null),'meanInferenceLatencyMs',round(avg(latency_ms))) from sellerpiece_r335_20261027_private.ai_requests where created_at>=p_start::timestamp at time zone p_timezone and created_at<(p_end+1)::timestamp at time zone p_timezone);
end $$;
alter function sellerpiece_r335_20261027.platform_snapshot(uuid,date,date,text,text) rename to platform_snapshot_before_ai;
create function sellerpiece_r335_20261027.platform_snapshot(p_actor uuid,p_start date,p_end date,p_timezone text default 'UTC',p_grain text default 'day') returns jsonb language plpgsql security definer set search_path='' as $$declare base jsonb;begin
 base:=sellerpiece_r335_20261027.platform_snapshot_before_ai(p_actor,p_start,p_end,p_timezone,p_grain);
 return jsonb_set(base,'{providerUsage}',coalesce(base->'providerUsage','{}')||sellerpiece_r335_20261027.ai_admin_totals(p_actor,p_start,p_end,p_timezone));
end $$;
do $$declare r record;begin for r in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='sellerpiece_r335_20261027' and p.proname in ('ai_configuration','ai_set_limits','ai_reserve','ai_mark_sent','ai_finish','save_research_product','materialize_research','review_research_keyword','save_research_group','archive_research','ai_admin_usage','ai_model_observation','ai_admin_totals','platform_snapshot','save_manual_research_keyword') loop execute format('revoke all on function %s from public,anon,authenticated',r.signature);execute format('grant execute on function %s to service_role',r.signature);end loop;end $$;
commit;

-- Source 20261021120242_mass_listing_intake.sql
begin;
-- Permit an empty bounded upload intake while retaining the existing non-empty legacy contract.
do $$declare c record;begin
 for c in select conname from pg_constraint where conrelid='sellerpiece_r335_20261027.listing_bulk_jobs'::regclass and contype='c' and pg_get_constraintdef(oid) like '%jsonb_array_length%' loop
  execute format('alter table sellerpiece_r335_20261027.listing_bulk_jobs drop constraint %I',c.conname);
 end loop;
end $$;
alter table sellerpiece_r335_20261027.listing_bulk_jobs add constraint listing_bulk_bounded_rows check(jsonb_typeof(data->'rows')='array' and jsonb_array_length(data->'rows') between case when data ? 'mass' then 0 else 1 end and 5000);
create table sellerpiece_r335_20261027.listing_media(
 tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,
 id text not null check(id ~ '^[a-f0-9]{64}$'),size integer not null check(size between 1 and 5242880),
 width integer not null check(width between 100 and 10000),height integer not null check(height between 100 and 10000),
 type text not null check(type in ('image/png','image/jpeg')),created_at timestamptz not null default now(),
 primary key(tenant_id,id),check(width::bigint*height<=40000000)
);
alter table sellerpiece_r335_20261027.listing_media enable row level security;
create policy tenant_read on sellerpiece_r335_20261027.listing_media for select to authenticated using(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=listing_media.tenant_id and m.user_id=(select auth.uid())));
-- Membership RLS on memberships also checks current verified account/session.
revoke all on sellerpiece_r335_20261027.listing_media from anon,authenticated;
grant select on sellerpiece_r335_20261027.listing_media to authenticated;
grant all on sellerpiece_r335_20261027.listing_media to service_role;
create table sellerpiece_r335_20261027.listing_mass_rows(
 tenant_id uuid not null,job_id uuid not null,row_id integer not null,input_hash text not null,
 draft_id uuid not null,created_at timestamptz not null default now(),
 primary key(tenant_id,job_id,row_id),
 foreign key(tenant_id,job_id) references sellerpiece_r335_20261027.listing_bulk_jobs(tenant_id,id),
 foreign key(tenant_id,draft_id) references sellerpiece_r335_20261027.listing_drafts(tenant_id,id)
);
create index listing_mass_draft on sellerpiece_r335_20261027.listing_mass_rows(tenant_id,draft_id);
alter table sellerpiece_r335_20261027.listing_mass_rows enable row level security;
create policy tenant_read on sellerpiece_r335_20261027.listing_mass_rows for select to authenticated using(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=listing_mass_rows.tenant_id and m.user_id=(select auth.uid())));
revoke all on sellerpiece_r335_20261027.listing_mass_rows from anon,authenticated;
grant select on sellerpiece_r335_20261027.listing_mass_rows to authenticated;
grant all on sellerpiece_r335_20261027.listing_mass_rows to service_role;
create function sellerpiece_r335_20261027.register_listing_media(p_actor uuid,p_tenant uuid,p_meta jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare saved sellerpiece_r335_20261027.listing_media;
begin
 if not sellerpiece_r335_20261027_private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 insert into sellerpiece_r335_20261027.listing_media(tenant_id,id,size,width,height,type) values(p_tenant,p_meta->>'id',(p_meta->>'size')::int,(p_meta->>'width')::int,(p_meta->>'height')::int,p_meta->>'type') on conflict do nothing;
 select * into strict saved from sellerpiece_r335_20261027.listing_media where tenant_id=p_tenant and id=p_meta->>'id';
 return to_jsonb(saved);
end $$;
revoke all on function sellerpiece_r335_20261027.register_listing_media(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.register_listing_media(uuid,uuid,jsonb) to service_role;
create function sellerpiece_r335_20261027.accept_mass_listing_row(p_actor uuid,p_tenant uuid,p_job uuid,p_row integer,p_hash text,p_draft uuid,p_data jsonb,p_definition uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare previous sellerpiece_r335_20261027.listing_mass_rows; job sellerpiece_r335_20261027.listing_bulk_jobs; saved jsonb; image_id text;
begin
 if not sellerpiece_r335_20261027_private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 select * into strict job from sellerpiece_r335_20261027.listing_bulk_jobs where tenant_id=p_tenant and id=p_job for update;
 if not coalesce((job.data->'mass'->>'sealed')::boolean,false) then raise exception 'Sealed Mass Submit required';end if;
 select * into previous from sellerpiece_r335_20261027.listing_mass_rows where tenant_id=p_tenant and job_id=p_job and row_id=p_row;
 if found then
  if previous.input_hash<>p_hash or previous.draft_id<>p_draft then raise exception 'Accepted row changed';end if;
  return jsonb_build_object('id',previous.draft_id,'replayed',true);
 end if;
 if not exists(select 1 from jsonb_array_elements(job.data->'rows') r where (r->>'row')::int=p_row) then raise exception 'Unknown intake row';end if;
 for image_id in select jsonb_array_elements_text(coalesce(p_data->'imageAssets','[]')) loop
  if not exists(select 1 from sellerpiece_r335_20261027.listing_media where tenant_id=p_tenant and id=image_id) then raise exception 'Image scope mismatch';end if;
 end loop;
 saved=sellerpiece_r335_20261027.save_listing_draft(p_actor,p_tenant,p_draft,0,p_data,p_definition);
 insert into sellerpiece_r335_20261027.listing_mass_rows(tenant_id,job_id,row_id,input_hash,draft_id) values(p_tenant,p_job,p_row,p_hash,p_draft);
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'mass_listing_row_accepted','listing_draft:'||p_draft::text);
 return saved;
end $$;
revoke all on function sellerpiece_r335_20261027.accept_mass_listing_row(uuid,uuid,uuid,integer,text,uuid,jsonb,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.accept_mass_listing_row(uuid,uuid,uuid,integer,text,uuid,jsonb,uuid) to service_role;
commit;

-- Source 20261021145754_listing_media_lifecycle.sql
begin;
alter table sellerpiece_r335_20261027.listing_media add column ready boolean not null default true,add column deleting boolean not null default false;
create index listing_media_cleanup on sellerpiece_r335_20261027.listing_media(tenant_id,created_at) where ready=false or deleting=true;
create or replace function sellerpiece_r335_20261027.register_listing_media(p_actor uuid,p_tenant uuid,p_meta jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare saved sellerpiece_r335_20261027.listing_media;
begin
 if not sellerpiece_r335_20261027_private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 insert into sellerpiece_r335_20261027.listing_media(tenant_id,id,size,width,height,type,ready) values(p_tenant,p_meta->>'id',(p_meta->>'size')::int,(p_meta->>'width')::int,(p_meta->>'height')::int,p_meta->>'type',coalesce((p_meta->>'ready')::boolean,true)) on conflict do nothing;
 select * into strict saved from sellerpiece_r335_20261027.listing_media where tenant_id=p_tenant and id=p_meta->>'id' for update;
 if saved.deleting then raise exception 'Image cleanup in progress; retry later';end if;
 if coalesce((p_meta->>'ready')::boolean,true) then update sellerpiece_r335_20261027.listing_media set ready=true where tenant_id=p_tenant and id=saved.id returning * into saved;end if;
 return to_jsonb(saved);
end $$;
-- Preserve the stable draft API while locking image rows against concurrent cleanup.
alter function sellerpiece_r335_20261027.save_listing_draft(uuid,uuid,uuid,bigint,jsonb,uuid) rename to save_listing_draft_before_media;
revoke all on function sellerpiece_r335_20261027.save_listing_draft_before_media(uuid,uuid,uuid,bigint,jsonb,uuid) from public,anon,authenticated;
create function sellerpiece_r335_20261027.save_listing_draft(p_actor uuid,p_tenant uuid,p_id uuid,p_expected bigint,p_data jsonb,p_definition uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare image text; found_image text;
begin
 if not sellerpiece_r335_20261027_private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 if jsonb_array_length(coalesce(p_data->'imageAssets','[]'))>9 then raise exception 'Image count exceeded';end if;
 for image in select jsonb_array_elements_text(coalesce(p_data->'imageAssets','[]')) loop
  select id into found_image from sellerpiece_r335_20261027.listing_media where tenant_id=p_tenant and id=image and ready and not deleting for share;
  if found_image is null then raise exception 'Image scope mismatch or unavailable';end if;
 end loop;
 return sellerpiece_r335_20261027.save_listing_draft_before_media(p_actor,p_tenant,p_id,p_expected,p_data,p_definition);
end $$;
revoke all on function sellerpiece_r335_20261027.save_listing_draft(uuid,uuid,uuid,bigint,jsonb,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.save_listing_draft(uuid,uuid,uuid,bigint,jsonb,uuid) to service_role;
create function sellerpiece_r335_20261027.claim_listing_media_cleanup(p_actor uuid,p_tenant uuid,p_finish text default null) returns jsonb language plpgsql security invoker set search_path='' as $$
declare ids jsonb;
begin
 if not sellerpiece_r335_20261027_private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 if p_finish is not null then
  delete from sellerpiece_r335_20261027.listing_media where tenant_id=p_tenant and id=p_finish and deleting;
  return jsonb_build_object('removed',found);
 end if;
 with candidates as (
  select m.id from sellerpiece_r335_20261027.listing_media m where m.tenant_id=p_tenant and m.created_at<now()-interval '48 hours'
  and not exists(select 1 from sellerpiece_r335_20261027.listing_revisions r where r.tenant_id=p_tenant and coalesce(r.data->'imageAssets','[]') ? m.id)
  and not exists(select 1 from sellerpiece_r335_20261027.listing_bulk_jobs j where j.tenant_id=p_tenant and j.status<>'cancelled' and exists(select 1 from jsonb_array_elements(j.data->'rows') r where coalesce(r->'localImages','[]') ? m.id))
  order by m.created_at limit 25 for update skip locked
 ), updated as (update sellerpiece_r335_20261027.listing_media m set deleting=true from candidates c where m.tenant_id=p_tenant and m.id=c.id returning m.id)
 select coalesce(jsonb_agg(id),'[]') into ids from updated;
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'listing_media_cleanup_claimed','count:'||jsonb_array_length(ids)::text);
 return ids;
end $$;
revoke all on function sellerpiece_r335_20261027.claim_listing_media_cleanup(uuid,uuid,text) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.claim_listing_media_cleanup(uuid,uuid,text) to service_role;
alter function sellerpiece_r335_20261027.accept_mass_listing_row(uuid,uuid,uuid,integer,text,uuid,jsonb,uuid) rename to accept_mass_listing_row_before_lifecycle;
revoke all on function sellerpiece_r335_20261027.accept_mass_listing_row_before_lifecycle(uuid,uuid,uuid,integer,text,uuid,jsonb,uuid) from public,anon,authenticated;
create function sellerpiece_r335_20261027.accept_mass_listing_row(p_actor uuid,p_tenant uuid,p_job uuid,p_row integer,p_hash text,p_draft uuid,p_data jsonb,p_definition uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare state text;
begin
 if not sellerpiece_r335_20261027_private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 select status into strict state from sellerpiece_r335_20261027.listing_bulk_jobs where tenant_id=p_tenant and id=p_job for update;
 if state='cancelled' then raise exception 'Intake abandoned';end if;
 return sellerpiece_r335_20261027.accept_mass_listing_row_before_lifecycle(p_actor,p_tenant,p_job,p_row,p_hash,p_draft,p_data,p_definition);
end $$;
revoke all on function sellerpiece_r335_20261027.accept_mass_listing_row(uuid,uuid,uuid,integer,text,uuid,jsonb,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.accept_mass_listing_row(uuid,uuid,uuid,integer,text,uuid,jsonb,uuid) to service_role;
commit;

-- Source 20261022121225_automation_projection_batching.sql
begin;

-- Retain the existing canonical JSON, writer authorization, CAS and immutable
-- event semantics. Batch each projection and avoid rewriting unchanged rows.
create or replace function sellerpiece_r335_20261027.save_automation_state(p_tenant uuid,p_expected bigint,p_state jsonb,p_actor uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare actual bigint; t text; key_name text; id_key text; append_only boolean;
begin
 if not exists(select 1 from sellerpiece_r335_20261027.memberships where tenant_id=p_tenant and user_id=p_actor and role in ('owner','admin')) then
  raise exception 'Writer access required';
 end if;
 if jsonb_typeof(p_state) is distinct from 'object' then raise exception 'Automation state must be an object'; end if;
 insert into sellerpiece_r335_20261027.automation_state(tenant_id,revision,data) values(p_tenant,0,'{}') on conflict do nothing;
 select revision into actual from sellerpiece_r335_20261027.automation_state where tenant_id=p_tenant for update;
 if actual is distinct from p_expected or (p_state->>'revision')::bigint is distinct from p_expected+1 then
  raise exception 'Automation changed; retry from current state';
 end if;
 update sellerpiece_r335_20261027.automation_state set revision=p_expected+1,data=p_state,updated_at=now() where tenant_id=p_tenant;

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
   execute format('insert into sellerpiece_r335_20261027.%I(tenant_id,id,data)
    select $1, record_id, value from (
      select distinct on (value->>$3) value->>$3 record_id,value
      from jsonb_array_elements(coalesce($2,''[]''::jsonb)) with ordinality x(value,ordinal)
      order by value->>$3,ordinal asc
    ) records on conflict do nothing',t) using p_tenant,p_state->key_name,id_key;
  else
   execute format('insert into sellerpiece_r335_20261027.%I as target(tenant_id,id,data)
    select $1, record_id, value from (
      select distinct on (value->>$3) value->>$3 record_id,value
      from jsonb_array_elements(coalesce($2,''[]''::jsonb)) with ordinality x(value,ordinal)
      order by value->>$3,ordinal desc
    ) records on conflict(tenant_id,id) do update set data=excluded.data
    where target.data is distinct from excluded.data',t) using p_tenant,p_state->key_name,id_key;
  end if;
 end loop;
 insert into sellerpiece_r335_20261027.ad_keywords as target(tenant_id,id,data)
 select p_tenant,value->>'id',value from (
  select distinct on (value->>'id') value from jsonb_array_elements(coalesce(p_state->'targets','[]'::jsonb)) with ordinality x(value,ordinal)
  where value->>'kind' in ('Keyword','Negative keyword') order by value->>'id',ordinal desc
 ) records on conflict(tenant_id,id) do update set data=excluded.data where target.data is distinct from excluded.data;
 insert into sellerpiece_r335_20261027.repricing_events(tenant_id,id,data)
 select p_tenant,value->>'id',value from jsonb_array_elements(coalesce(p_state->'executions','[]'::jsonb)) x(value)
 where value->>'module'='repricer' on conflict do nothing;
 insert into sellerpiece_r335_20261027.price_history(tenant_id,id,data)
 select p_tenant,value->>'id',value from jsonb_array_elements(coalesce(p_state->'executions','[]'::jsonb)) x(value)
 where value->>'module'='repricer' and value->>'action'='price' and value->>'status'='Applied (simulation)' on conflict do nothing;
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_state_saved',(p_expected+1)::text);
end $$;
revoke execute on function sellerpiece_r335_20261027.save_automation_state(uuid,bigint,jsonb,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.save_automation_state(uuid,bigint,jsonb,uuid) to service_role;

commit;

-- Source 20261023090829_automation_v3_incremental.sql
begin;
-- Additive, dormant until explicit per-tenant activation. Never auto-enroll users.
create table sellerpiece_r335_20261027.automation_v3_control(
 tenant_id uuid primary key references sellerpiece_r335_20261027.tenants(id) on delete cascade,
 active boolean not null default true, config_version bigint not null default 1,
 generation bigint not null, config jsonb not null, collections text[] not null,
 activated_at timestamptz not null default now()
);
create table sellerpiece_r335_20261027.automation_v3_archive(
 tenant_id uuid primary key references sellerpiece_r335_20261027.tenants(id) on delete cascade,
 source_revision bigint not null, source_hash text not null, data jsonb not null,
 created_at timestamptz not null default now()
);
create table sellerpiece_r335_20261027.automation_v3_records(
 tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,
 kind text not null check(kind in ('rules','assignments','models','modelHistory','observations','campaigns','adGroups','targets','searchTerms','ppcRules','proposals','executions','approvals')),
 id text not null check(length(id) between 1 and 200), entity_id text,
 version bigint not null default 1 check(version>0), data jsonb not null check(jsonb_typeof(data)='object'),
 sequence bigint generated always as identity, primary key(tenant_id,kind,id)
);
create index automation_v3_entity on sellerpiece_r335_20261027.automation_v3_records(tenant_id,kind,entity_id,sequence desc);
create index automation_v3_page on sellerpiece_r335_20261027.automation_v3_records(tenant_id,kind,sequence desc);
create table sellerpiece_r335_20261027.automation_v3_listings(
 tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade, product_id text not null, version bigint not null,
 primary key(tenant_id,product_id)
);
create table sellerpiece_r335_20261027.automation_v3_receipts(
 tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,
 id uuid not null, intent_hash text not null, response jsonb not null,
 created_at timestamptz not null default now(), primary key(tenant_id,id)
);
create function sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant uuid,p_actor uuid,p_write boolean) returns void
language plpgsql security invoker set search_path='' as $$begin
 if not exists(select 1 from sellerpiece_r335_20261027.memberships m join sellerpiece_r335_20261027.account_profiles a on a.user_id=m.user_id
 where m.tenant_id=p_tenant and m.user_id=p_actor and a.approval='approved' and (not p_write or m.role in ('owner','admin'))) then raise exception 'Workspace access denied';end if;
end $$;
create function sellerpiece_r335_20261027_private.automation_v3_key(p_kind text,p_data jsonb,p_ordinal bigint) returns text
language sql immutable security invoker set search_path='' as $$select case
 when p_kind in ('models','assignments') then p_data->>'productId'
 when p_kind='modelHistory' then 'legacy-'||p_ordinal::text else p_data->>'id' end$$;
create function sellerpiece_r335_20261027.automation_v3_export(p_tenant uuid,p_actor uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r335_20261027.automation_v3_control; s jsonb; k text;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,false);
 select * into strict h from sellerpiece_r335_20261027.automation_v3_control where tenant_id=p_tenant and active;
 s:=h.config||jsonb_build_object('revision',h.generation);
 foreach k in array h.collections loop
 s:=s||jsonb_build_object(k,(select coalesce(jsonb_agg(data order by sequence),'[]'::jsonb) from sellerpiece_r335_20261027.automation_v3_records where tenant_id=p_tenant and kind=k));
 end loop;return s;
end $$;
create function sellerpiece_r335_20261027.activate_automation_v3(p_tenant uuid,p_actor uuid,p_expected bigint,p_backup_hash text) returns void
language plpgsql security invoker set search_path='' as $$
declare s jsonb; actual bigint; hash text; k text; projection_table text; conflict boolean; r jsonb; n bigint; key text; fields text[]:=array['rules','assignments','models','modelHistory','observations','campaigns','adGroups','targets','searchTerms','ppcRules','proposals','executions','approvals']; present text[]:='{}';
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant::text,0));
 select data,revision into strict s,actual from sellerpiece_r335_20261027.automation_state where tenant_id=p_tenant for update;
 hash:=encode(sha256(convert_to(s::text,'UTF8')),'hex');
 if actual is distinct from p_expected or p_backup_hash is distinct from hash then raise exception 'Verified backup hash or source revision changed';end if;
 if exists(select 1 from sellerpiece_r335_20261027.automation_v3_control where tenant_id=p_tenant) then raise exception 'Already initialized';end if;
 if octet_length(s::text)>67108864 or jsonb_typeof(s) is distinct from 'object' then raise exception 'Unsupported activation size or shape';end if;
 foreach k in array fields loop
 if s ? k then
 if jsonb_typeof(s->k) is distinct from 'array' then raise exception 'Invalid legacy collection %',k;end if;
 present:=array_append(present,k);
 for r,n in select value,ordinality from jsonb_array_elements(s->k) with ordinality loop
 key:=sellerpiece_r335_20261027_private.automation_v3_key(k,r,n);
 if k in ('observations','executions','approvals') then
 projection_table:=case k when 'observations' then 'competitor_observations' when 'executions' then 'automation_execution_logs' else 'seller_approvals' end;
 execute format('select exists(select 1 from sellerpiece_r335_20261027.%I where tenant_id=$1 and id=$2 and data is distinct from $3)',projection_table) into conflict using p_tenant,key,r;
 if conflict then raise exception 'Conflicting immutable legacy projection in %',k;end if;
 end if;
 if jsonb_typeof(r) is distinct from 'object' or key is null or length(key) not between 1 and 200 or octet_length(r::text)>262144 then raise exception 'Invalid legacy record in %',k;end if;
 if k in ('proposals','executions') and r ? 'productId' and r ? 'entityId' and r->>'productId' is distinct from r->>'entityId' then raise exception 'Conflicting record identity';end if;
 insert into sellerpiece_r335_20261027.automation_v3_records(tenant_id,kind,id,entity_id,data) values(p_tenant,k,key,case when k in ('proposals','executions') then r->>'entityId' else r->>'productId' end,r);
 end loop;
 end if;end loop;
 if (select count(*) from sellerpiece_r335_20261027.automation_v3_records where tenant_id=p_tenant)>100000 then raise exception 'Activation record limit exceeded';end if;
 insert into sellerpiece_r335_20261027.automation_v3_archive(tenant_id,source_revision,source_hash,data) values(p_tenant,actual,hash,s);
 insert into sellerpiece_r335_20261027.automation_v3_control(tenant_id,generation,config,collections) values(p_tenant,actual,s-fields-'revision',present);
 insert into sellerpiece_r335_20261027.automation_v3_listings(tenant_id,product_id,version) select p_tenant,id,actual from sellerpiece_r335_20261027.products where tenant_id=p_tenant;
 if sellerpiece_r335_20261027.automation_v3_export(p_tenant,p_actor) is distinct from s then raise exception 'Activation round-trip mismatch';end if;
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_v3_activated',hash);
end $$;
create function sellerpiece_r335_20261027_private.automation_v3_legacy_fence() returns trigger language plpgsql security invoker set search_path='' as $$
declare old_tenant uuid; new_tenant uuid;begin
 if tg_op<>'INSERT' then old_tenant:=old.tenant_id;end if;
 if tg_op<>'DELETE' then new_tenant:=new.tenant_id;end if;
 if tg_op='DELETE' and pg_trigger_depth()>1 then return old;end if;
 if exists(select 1 from sellerpiece_r335_20261027.automation_v3_control where tenant_id in(old_tenant,new_tenant) and active) then raise exception 'Automation uses normalized persistence';end if;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
create trigger automation_v3_legacy_fence before insert or update or delete on sellerpiece_r335_20261027.automation_state for each row execute function sellerpiece_r335_20261027_private.automation_v3_legacy_fence();
-- RLS complements existing membership/session policies; clients have no write grant.
do $$declare t text;begin foreach t in array array['automation_v3_control','automation_v3_archive','automation_v3_records','automation_v3_listings','automation_v3_receipts'] loop
 execute format('alter table sellerpiece_r335_20261027.%I enable row level security',t);
 execute format('revoke all on sellerpiece_r335_20261027.%I from public,anon,authenticated,service_role',t);
 execute format('grant select,insert,update,delete on sellerpiece_r335_20261027.%I to service_role',t);
 if t not in ('automation_v3_archive','automation_v3_receipts') then
 execute format('grant select on sellerpiece_r335_20261027.%I to authenticated',t);
 execute format('create policy tenant_read on sellerpiece_r335_20261027.%I for select to authenticated using(exists(select 1 from sellerpiece_r335_20261027.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',t,t);
 end if;
 end loop;end $$;
revoke all on sequence sellerpiece_r335_20261027.automation_v3_records_sequence_seq from public,anon,authenticated,service_role;
grant usage,select on sequence sellerpiece_r335_20261027.automation_v3_records_sequence_seq to service_role;
revoke all on function sellerpiece_r335_20261027_private.automation_v3_authorize(uuid,uuid,boolean),sellerpiece_r335_20261027_private.automation_v3_key(text,jsonb,bigint),sellerpiece_r335_20261027_private.automation_v3_legacy_fence(),sellerpiece_r335_20261027.activate_automation_v3(uuid,uuid,bigint,text),sellerpiece_r335_20261027.automation_v3_export(uuid,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027_private.automation_v3_authorize(uuid,uuid,boolean),sellerpiece_r335_20261027_private.automation_v3_key(text,jsonb,bigint),sellerpiece_r335_20261027_private.automation_v3_legacy_fence(),sellerpiece_r335_20261027.activate_automation_v3(uuid,uuid,bigint,text),sellerpiece_r335_20261027.automation_v3_export(uuid,uuid) to service_role;
create function sellerpiece_r335_20261027.automation_v3_commit(p_tenant uuid,p_actor uuid,p_event uuid,p_intent jsonb,p_config_version bigint,p_versions jsonb,p_changes jsonb,p_config jsonb default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r335_20261027.automation_v3_control; receipt sellerpiece_r335_20261027.automation_v3_receipts; intent_hash text; r jsonb; current_row sellerpiece_r335_20261027.automation_v3_records;
 key text; entity text; parent_module text; v_kind text; expected bigint; actual bigint; changed int:=0; global_change boolean:=false;
 before_changes int; touched text[]:='{}'; output jsonb:='[]'; versions jsonb; response jsonb;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,true);
 if p_event is null or p_intent is null or octet_length(p_intent::text)>262144 or jsonb_typeof(p_versions) is distinct from 'array' or jsonb_typeof(p_changes) is distinct from 'array'
 or octet_length(jsonb_build_object('intent',p_intent,'versions',p_versions,'changes',p_changes,'config',p_config)::text)>2097152 or octet_length(p_versions::text)>65536 or jsonb_array_length(p_versions)>100 or jsonb_array_length(p_changes)>1000 or octet_length(p_changes::text)>2097152 then raise exception 'Invalid bounded mutation';end if;
 intent_hash:=encode(sha256(convert_to(jsonb_build_object('actor',p_actor,'intent',p_intent)::text,'UTF8')),'hex');
 select * into strict h from sellerpiece_r335_20261027.automation_v3_control where tenant_id=p_tenant and active for update;
 select * into receipt from sellerpiece_r335_20261027.automation_v3_receipts where tenant_id=p_tenant and id=p_event;
 if found then
 if receipt.intent_hash is distinct from intent_hash then raise exception 'Idempotency intent changed';end if;
 return receipt.response;
 end if;
 if h.config_version is distinct from p_config_version then raise exception 'Configuration changed; reload';end if;
 if exists(select 1 from jsonb_array_elements(p_versions) x group by x->>'productId' having count(*)>1) or exists(select 1 from jsonb_array_elements(p_changes) x group by x->>'kind',x->>'id' having count(*)>1) then raise exception 'Duplicate mutation key';end if;
 for r in select value from jsonb_array_elements(p_versions) order by value->>'productId' loop
 if r->>'productId' is null or length(r->>'productId') not between 1 and 200 then raise exception 'Invalid bounded listing key';end if;
 select version into actual from sellerpiece_r335_20261027.automation_v3_listings where tenant_id=p_tenant and product_id=r->>'productId' for update;
 if not found or actual is distinct from (r->>'version')::bigint or not exists(select 1 from sellerpiece_r335_20261027.products where tenant_id=p_tenant and id=r->>'productId') then raise exception 'Listing changed or unavailable';end if;
 end loop;
 if p_config is not null then
 if jsonb_typeof(p_config) is distinct from 'object' or octet_length(p_config::text)>262144 or p_config ?| array['revision','rules','assignments','models','observations','executions','proposals','approvals','modelHistory','campaigns','adGroups','targets','searchTerms','ppcRules'] then raise exception 'Invalid configuration';end if;
 global_change:=p_config is distinct from h.config;
 end if;
 for r in select value from jsonb_array_elements(p_changes) order by case when value->>'kind'='modelHistory' then 0 else 1 end,value->>'kind',value->>'id' loop
 v_kind:=r->>'kind';key:=r->>'id';expected:=(r->>'expectedVersion')::bigint;before_changes:=changed;
 if v_kind is null or v_kind not in ('rules','assignments','models','modelHistory','observations','campaigns','adGroups','targets','searchTerms','ppcRules','proposals','executions','approvals') then raise exception 'Invalid record kind';end if;
 if key is null or length(key) not between 1 and 200 or expected is null or expected<0 then raise exception 'Invalid record version or key';end if;
 select * into current_row from sellerpiece_r335_20261027.automation_v3_records where tenant_id=p_tenant and automation_v3_records.kind=v_kind and id=key for update;
 actual:=case when found then current_row.version else 0 end;
 if r->'data' is null or r->'data'='null'::jsonb then
 if v_kind in ('models','modelHistory','observations','executions','approvals','proposals') then raise exception 'Immutable history';end if;
 if actual is distinct from expected then raise exception 'Record changed';end if;
 if actual>0 then
 entity:=current_row.entity_id;
 if v_kind in ('assignments','models') and not exists(select 1 from jsonb_array_elements(p_versions) v where v->>'productId'=entity) then raise exception 'Listing version required';end if;
 delete from sellerpiece_r335_20261027.automation_v3_records where tenant_id=p_tenant and automation_v3_records.kind=v_kind and id=key;
 changed:=changed+1;output:=output||jsonb_build_array(jsonb_build_object('kind',v_kind,'id',key,'deleted',true));
 if v_kind in ('assignments','models') then touched:=array_append(touched,entity);end if;
 end if;
 else
 if jsonb_typeof(r->'data') is distinct from 'object' or octet_length((r->'data')::text)>262144 then raise exception 'Invalid record data';end if;
 if v_kind in ('proposals','executions') and r->'data' ? 'productId' and r->'data' ? 'entityId' and r->'data'->>'productId' is distinct from r->'data'->>'entityId' then raise exception 'Conflicting record identity';end if;
 entity:=case when v_kind in ('proposals','executions') then r->'data'->>'entityId' else r->'data'->>'productId' end;
 if v_kind='approvals' and actual=0 then
 select x.entity_id,x.data->>'module' into entity,parent_module from sellerpiece_r335_20261027.automation_v3_records x where x.tenant_id=p_tenant and x.kind='proposals' and x.id=r->'data'->>'proposalId';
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
 insert into sellerpiece_r335_20261027.automation_v3_records as target(tenant_id,kind,id,entity_id,version,data) values(p_tenant,v_kind,key,entity,actual+1,r->'data')
 on conflict(tenant_id,kind,id) do update set version=excluded.version,data=excluded.data,entity_id=excluded.entity_id;
 changed:=changed+1;output:=output||jsonb_build_array(jsonb_build_object('kind',v_kind,'id',key,'data',r->'data','version',actual+1));
 if v_kind in ('assignments','models','observations') then touched:=array_append(touched,entity);end if;
 end if;
 end if;
 if changed>before_changes and v_kind in ('rules','campaigns','adGroups','targets','searchTerms','ppcRules') then global_change:=true;end if;
 end loop;
 -- Only actual input changes invalidate a SKU; proposal/status history is not input.
 update sellerpiece_r335_20261027.automation_v3_listings set version=version+1 where tenant_id=p_tenant and product_id=any(touched);
 update sellerpiece_r335_20261027.automation_v3_control set config=coalesce(p_config,config),config_version=config_version+case when global_change then 1 else 0 end,
 generation=generation+case when changed>0 or global_change then 1 else 0 end,
 collections=(select array_agg(distinct k) from unnest(collections||(select coalesce(array_agg(distinct value->>'kind'),'{}') from jsonb_array_elements(p_changes))) k)
 where tenant_id=p_tenant returning * into h;
 select coalesce(jsonb_object_agg(product_id,version),'{}') into versions from sellerpiece_r335_20261027.automation_v3_listings where tenant_id=p_tenant and product_id in(select value->>'productId' from jsonb_array_elements(p_versions));
 response:=jsonb_build_object('version',3,'generation',h.generation,'configVersion',h.config_version,'listingVersions',versions,'changes',output,'changedRows',changed,'config',case when global_change then h.config else null end);
 insert into sellerpiece_r335_20261027.automation_v3_receipts(tenant_id,id,intent_hash,response) values(p_tenant,p_event,intent_hash,response);
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_v3_mutation',p_event::text);
 return response;
end $$;
revoke all on function sellerpiece_r335_20261027.automation_v3_commit(uuid,uuid,uuid,jsonb,bigint,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.automation_v3_commit(uuid,uuid,uuid,jsonb,bigint,jsonb,jsonb,jsonb) to service_role;

create function sellerpiece_r335_20261027_private.automation_v3_immutable() returns trigger language plpgsql security invoker set search_path='' as $$begin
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
create trigger automation_v3_archive_immutable before update or delete on sellerpiece_r335_20261027.automation_v3_archive for each row execute function sellerpiece_r335_20261027_private.automation_v3_immutable();
create trigger automation_v3_history_immutable before update or delete on sellerpiece_r335_20261027.automation_v3_records for each row execute function sellerpiece_r335_20261027_private.automation_v3_immutable();
create trigger automation_v3_receipt_immutable before update or delete on sellerpiece_r335_20261027.automation_v3_receipts for each row execute function sellerpiece_r335_20261027_private.automation_v3_immutable();
revoke update,delete on sellerpiece_r335_20261027.automation_v3_receipts from service_role;
-- Private trigger privilege is limited to counters derived from already-authorized rows.
-- It cannot be called as an ordinary function and checks authenticated writers again.
create function sellerpiece_r335_20261027_private.automation_v3_invalidate() returns trigger language plpgsql security definer set search_path='' as $$
declare previous jsonb; current_value jsonb; r jsonb; tenant uuid; product text;
begin
 if tg_op<>'INSERT' then previous:=to_jsonb(old);end if;
 if tg_op<>'DELETE' then current_value:=to_jsonb(new);end if;
 for r in select distinct jsonb_build_object('tenant_id',value->>'tenant_id','product',case tg_table_name when 'products' then value->>'id' when 'cost_history' then value->>'product_id' when 'orders' then value->'data'->>'productId' else null end)
 from jsonb_array_elements(jsonb_build_array(previous,current_value)) where value is distinct from 'null'::jsonb loop
 tenant:=(r->>'tenant_id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||tenant::text,0));
 if current_setting('role',true) in ('anon','authenticated') and not exists(select 1 from sellerpiece_r335_20261027.memberships m join sellerpiece_r335_20261027.account_profiles a on a.user_id=m.user_id where m.tenant_id=tenant and m.user_id=(select auth.uid()) and m.role in ('owner','admin') and a.approval='approved' and (select sellerpiece_r335_20261027_private.active_seller_session())) then raise exception 'Workspace access denied';end if;
 perform 1 from sellerpiece_r335_20261027.automation_v3_control where tenant_id=tenant and active for update;
 if not found then continue;end if;
 if tg_table_name in ('preferences','credentials') then
 update sellerpiece_r335_20261027.automation_v3_control set config_version=config_version+1,generation=generation+1 where tenant_id=tenant;
 else
 product:=r->>'product';
 if product is not null then
 insert into sellerpiece_r335_20261027.automation_v3_listings as target(tenant_id,product_id,version) values(tenant,product,1) on conflict(tenant_id,product_id) do update set version=target.version+1;
 end if;
 end if;
 end loop;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
create trigger automation_v3_product_input after insert or update or delete on sellerpiece_r335_20261027.products for each row execute function sellerpiece_r335_20261027_private.automation_v3_invalidate();
create trigger automation_v3_cost_input after insert or update or delete on sellerpiece_r335_20261027.cost_history for each row execute function sellerpiece_r335_20261027_private.automation_v3_invalidate();
create trigger automation_v3_order_input after insert or update or delete on sellerpiece_r335_20261027.orders for each row execute function sellerpiece_r335_20261027_private.automation_v3_invalidate();
create trigger automation_v3_preferences_input after insert or update or delete on sellerpiece_r335_20261027.preferences for each row execute function sellerpiece_r335_20261027_private.automation_v3_invalidate();
create trigger automation_v3_account_input after insert or update or delete on sellerpiece_r335_20261027_private.credentials for each row execute function sellerpiece_r335_20261027_private.automation_v3_invalidate();
create function sellerpiece_r335_20261027.automation_v3_page(p_tenant uuid,p_actor uuid,p_kind text,p_before bigint default null,p_limit int default 50,p_entity text default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare items jsonb; cursor text; h sellerpiece_r335_20261027.automation_v3_control;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,false);
 if p_limit is null or p_limit not between 1 and 100 or p_before<=0 or length(p_entity)>200 then raise exception 'Invalid history page';end if;
 if p_kind is null or p_kind not in ('rules','assignments','models','modelHistory','observations','campaigns','adGroups','targets','searchTerms','ppcRules','proposals','executions','approvals') then raise exception 'Invalid page kind';end if;
 select * into strict h from sellerpiece_r335_20261027.automation_v3_control where tenant_id=p_tenant and active;
 with rows as(select id,version,data,sequence from sellerpiece_r335_20261027.automation_v3_records where tenant_id=p_tenant and kind=p_kind and (p_entity is null or entity_id=p_entity) and (p_before is null or sequence<p_before) order by sequence desc limit p_limit+1),
 numbered as(select *,row_number() over(order by sequence desc) n from rows)
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'version',version,'data',data,'sequence',sequence::text) order by sequence desc) filter(where n<=p_limit),'[]'::jsonb),case when count(*)>p_limit then min(sequence) filter(where n<=p_limit)::text else null end into items,cursor from numbered;
 return jsonb_build_object('items',items,'nextCursor',cursor,'configVersion',h.config_version);
end $$;
create function sellerpiece_r335_20261027.deactivate_automation_v3(p_tenant uuid,p_actor uuid,p_generation bigint) returns void
language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r335_20261027.automation_v3_control; s jsonb; actual bigint; hash text; archive sellerpiece_r335_20261027.automation_v3_archive;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,true);
 select * into strict h from sellerpiece_r335_20261027.automation_v3_control where tenant_id=p_tenant and active for update;
 if h.generation is distinct from p_generation then raise exception 'Normalized state changed';end if;
 select revision,encode(sha256(convert_to(data::text,'UTF8')),'hex') into strict actual,hash from sellerpiece_r335_20261027.automation_state where tenant_id=p_tenant for update;
 select * into strict archive from sellerpiece_r335_20261027.automation_v3_archive where tenant_id=p_tenant;
 if actual is distinct from archive.source_revision or hash is distinct from archive.source_hash then raise exception 'Archived legacy source changed';end if;
 s:=sellerpiece_r335_20261027.automation_v3_export(p_tenant,p_actor)||jsonb_build_object('revision',actual+1);
 update sellerpiece_r335_20261027.automation_v3_control set active=false where tenant_id=p_tenant;
 perform sellerpiece_r335_20261027.save_automation_state(p_tenant,actual,s,p_actor);
 if (select data from sellerpiece_r335_20261027.automation_state where tenant_id=p_tenant) is distinct from s then raise exception 'Rollback materialization mismatch';end if;
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_v3_deactivated',h.generation::text);
end $$;
revoke all on function sellerpiece_r335_20261027_private.automation_v3_immutable(),sellerpiece_r335_20261027_private.automation_v3_invalidate(),sellerpiece_r335_20261027.automation_v3_page(uuid,uuid,text,bigint,int,text),sellerpiece_r335_20261027.deactivate_automation_v3(uuid,uuid,bigint) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027_private.automation_v3_immutable(),sellerpiece_r335_20261027_private.automation_v3_invalidate(),sellerpiece_r335_20261027.automation_v3_page(uuid,uuid,text,bigint,int,text),sellerpiece_r335_20261027.deactivate_automation_v3(uuid,uuid,bigint) to service_role;

create function sellerpiece_r335_20261027_private.automation_v3_financial_guard() returns trigger language plpgsql security invoker set search_path='' as $$begin
 if new.kind not in ('models','modelHistory') then return new;end if;
 if new.entity_id is distinct from new.data->>'productId' then raise exception 'Financial record identity mismatch';end if;
 perform 1 from sellerpiece_r335_20261027.automation_v3_control where tenant_id=new.tenant_id and active for update;
 if new.data#>>'{financial,revision}' is not null and exists(select 1 from sellerpiece_r335_20261027.automation_v3_records x
 where x.tenant_id=new.tenant_id and x.kind in ('models','modelHistory') and x.entity_id=new.entity_id
 and x.data#>>'{financial,revision}'=new.data#>>'{financial,revision}' and x.data->'financial' is distinct from new.data->'financial') then raise exception 'Conflicting financial history';end if;
 if tg_op='UPDATE' and old.kind='models' and old.data->'financial' is not null and old.data->'financial'<>'null'::jsonb and old.data->'financial' is distinct from new.data->'financial' then
 if not exists(select 1 from sellerpiece_r335_20261027.automation_v3_records x where x.tenant_id=old.tenant_id and x.kind='modelHistory' and x.entity_id=old.entity_id and x.data=old.data) then raise exception 'Preserve prior financial model before replacement';end if;
 if new.data#>>'{financial,revision}' is not null and (new.data#>>'{financial,revision}')::bigint<=(old.data#>>'{financial,revision}')::bigint then raise exception 'Financial revision must advance';end if;
 end if;
 return new;
end $$;
create trigger automation_v3_financial_guard before insert or update on sellerpiece_r335_20261027.automation_v3_records for each row execute function sellerpiece_r335_20261027_private.automation_v3_financial_guard();
revoke all on function sellerpiece_r335_20261027_private.automation_v3_financial_guard() from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027_private.automation_v3_financial_guard() to service_role;

commit;

-- Source 20261023123534_automation_v3_repository.sql
begin;
-- Dormant repository read path. No activation or backfill occurs in this migration.
create index orders_by_listing_period on sellerpiece_r335_20261027.orders(tenant_id,(data->>'productId'),order_date);
create function sellerpiece_r335_20261027.automation_v3_edit_context(p_tenant uuid,p_actor uuid,p_products text[],p_now timestamptz)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r335_20261027.automation_v3_control; products jsonb; records jsonb; orders jsonb; prefs jsonb; versions jsonb; local_day date;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,true);
 if p_products is null or cardinality(p_products) not between 1 and 100 or cardinality(p_products)<>(select count(distinct x) from unnest(p_products) x)
 or exists(select 1 from unnest(p_products) x where x is null or length(x) not between 1 and 200) or p_now is null then raise exception 'Invalid selected listings';end if;
 -- Pin the version header while reading a consistent decision-input set. Every relevant
 -- writer advances or locks this header before it can commit its input changes.
 select * into strict h from sellerpiece_r335_20261027.automation_v3_control where tenant_id=p_tenant and active for share;
 select coalesce(data,'{"timezone":"Asia/Calcutta","businessName":"Seller workspace","lowStockDays":30}'::jsonb) into prefs from sellerpiece_r335_20261027.preferences where tenant_id=p_tenant;
 prefs:=coalesce(prefs,'{"timezone":"Asia/Calcutta","businessName":"Seller workspace","lowStockDays":30}'::jsonb);
 local_day:=(p_now at time zone coalesce(prefs->>'timezone','Asia/Calcutta'))::date;
 select jsonb_agg(data order by id) into products from sellerpiece_r335_20261027.products where tenant_id=p_tenant and id=any(p_products);
 if coalesce(jsonb_array_length(products),0)<>cardinality(p_products) then raise exception 'Listing unavailable in workspace';end if;
 select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'id',id,'version',version,'data',data) order by sequence),'[]') into records from
 (select * from sellerpiece_r335_20261027.automation_v3_records where tenant_id=p_tenant and (kind='rules' or (kind='assignments' and entity_id=any(p_products))) order by sequence limit 1101) r;
 if jsonb_array_length(records)>1100 then raise exception 'Profile context capacity exceeded';end if;
 -- Enrollment captures the R1 baseline velocity. Fetch all qualifying rows or fail
 -- closed; a result cap must never silently change that baseline.
 select coalesce(jsonb_agg(data order by order_date,id),'[]') into orders from
 (select id,order_date,data from sellerpiece_r335_20261027.orders where tenant_id=p_tenant and data->>'productId'=any(p_products) and order_date between local_day-179 and least(local_day,(p_now at time zone 'UTC')::date) order by order_date,id limit 10001) o;
 if jsonb_array_length(orders)>10000 then raise exception 'Order context capacity exceeded';end if;
 select jsonb_agg(jsonb_build_object('productId',product_id,'version',version) order by product_id) into versions from sellerpiece_r335_20261027.automation_v3_listings where tenant_id=p_tenant and product_id=any(p_products);
 if coalesce(jsonb_array_length(versions),0)<>cardinality(p_products) then raise exception 'Listing version unavailable';end if;
 return jsonb_build_object('tenantId',p_tenant,'configVersion',h.config_version,'generation',h.generation,'config',h.config,'products',products,'records',records,'orders',orders,'preferences',prefs,'listingVersions',versions);
end $$;
create function sellerpiece_r335_20261027.automation_v3_replay(p_tenant uuid,p_actor uuid,p_event uuid,p_intent jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r sellerpiece_r335_20261027.automation_v3_receipts; hash text;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,true);
 if p_event is null or p_intent is null or octet_length(p_intent::text)>262144 then raise exception 'Invalid intent';end if;
 select * into r from sellerpiece_r335_20261027.automation_v3_receipts where tenant_id=p_tenant and id=p_event;
 if not found then return null;end if;
 hash:=encode(sha256(convert_to(jsonb_build_object('actor',p_actor,'intent',p_intent)::text,'UTF8')),'hex');
 if r.intent_hash is distinct from hash then raise exception 'Idempotency intent changed';end if;
 return r.response;
end $$;
revoke all on function sellerpiece_r335_20261027.automation_v3_edit_context(uuid,uuid,text[],timestamptz),sellerpiece_r335_20261027.automation_v3_replay(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.automation_v3_edit_context(uuid,uuid,text[],timestamptz),sellerpiece_r335_20261027.automation_v3_replay(uuid,uuid,uuid,jsonb) to service_role;
commit;

-- Source 20261024075758_automation_v3_application.sql
begin;
create or replace function sellerpiece_r335_20261027_private.automation_v3_invalidate() returns trigger language plpgsql security definer set search_path='' as $$
declare previous jsonb; current_value jsonb; r jsonb; tenant uuid; product text;
begin
 if tg_op<>'INSERT' then previous:=to_jsonb(old);end if;
 if tg_op<>'DELETE' then current_value:=to_jsonb(new);end if;
 for r in select distinct jsonb_build_object('tenant_id',value->>'tenant_id','product',case tg_table_name when 'products' then value->>'id' when 'cost_history' then value->>'product_id' when 'orders' then value->'data'->>'productId' else null end)
 from jsonb_array_elements(jsonb_build_array(previous,current_value)) where value is distinct from 'null'::jsonb loop
 tenant:=(r->>'tenant_id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||tenant::text,0));
 if current_setting('role',true) in ('anon','authenticated') and not exists(select 1 from sellerpiece_r335_20261027.memberships m join sellerpiece_r335_20261027.account_profiles a on a.user_id=m.user_id where m.tenant_id=tenant and m.user_id=(select auth.uid()) and m.role in ('owner','admin') and a.approval='approved' and (select sellerpiece_r335_20261027_private.active_seller_session())) then raise exception 'Workspace access denied';end if;
 perform 1 from sellerpiece_r335_20261027.automation_v3_control where tenant_id=tenant and active for update;
 if not found then continue;end if;
 if tg_table_name in ('preferences','credentials','campaigns') then
 update sellerpiece_r335_20261027.automation_v3_control set config_version=config_version+1,generation=generation+1 where tenant_id=tenant;
 else
 product:=r->>'product';
 if product is not null then
 insert into sellerpiece_r335_20261027.automation_v3_listings as target(tenant_id,product_id,version) values(tenant,product,1) on conflict(tenant_id,product_id) do update set version=target.version+1;
 end if;
 end if;
 end loop;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
-- PPC safety now reads authoritative campaign metrics as well as normalized
-- settings. Those inputs must invalidate the same header used at commit.
create trigger automation_v3_campaign_input after insert or update or delete on sellerpiece_r335_20261027.campaigns
for each row execute function sellerpiece_r335_20261027_private.automation_v3_invalidate();
-- Current-state hydration is separate from cursor history. This function never
-- reads canonical JSON or activates a tenant. A bounded overflow rejects.
create function sellerpiece_r335_20261027.automation_v3_snapshot(p_tenant uuid,p_actor uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r335_20261027.automation_v3_control; s jsonb; k text; rows jsonb; versions jsonb; result jsonb;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,false);
 select * into strict h from sellerpiece_r335_20261027.automation_v3_control where tenant_id=p_tenant and active for share;
 s:=h.config||jsonb_build_object('revision',h.generation,'modelHistory','[]'::jsonb,'approvals','[]'::jsonb);
 foreach k in array array['rules','assignments','models','campaigns','adGroups','targets','searchTerms','ppcRules'] loop
   select coalesce(jsonb_agg(data order by sequence),'[]') into rows from
   (select data,sequence from sellerpiece_r335_20261027.automation_v3_records where tenant_id=p_tenant and kind=k order by sequence limit 10001) r;
   if jsonb_array_length(rows)>10000 then raise exception 'Current state capacity exceeded';end if;
   s:=s||jsonb_build_object(k,rows);
 end loop;
 -- Only the latest observation is needed for current decisions. Retained offer
 -- and decision histories remain reachable by the existing indexed cursor RPC.
 select coalesce(jsonb_agg(data order by sequence),'[]') into rows from
 (select distinct on (entity_id) data,sequence from sellerpiece_r335_20261027.automation_v3_records where tenant_id=p_tenant and kind='observations'
 order by entity_id,(data->>'observedAt')::timestamptz desc nulls last,id desc limit 10001) r;
 if jsonb_array_length(rows)>10000 then raise exception 'Observation capacity exceeded';end if;
 s:=s||jsonb_build_object('observations',rows);
 foreach k in array array['proposals','executions'] loop
   select coalesce(jsonb_agg(data order by sequence),'[]') into rows from
   (select data,sequence from sellerpiece_r335_20261027.automation_v3_records where tenant_id=p_tenant and kind=k order by sequence desc limit 50) r;
   s:=s||jsonb_build_object(k,rows);
 end loop;
 select coalesce(jsonb_object_agg(product_id,version),'{}') into versions from
 (select product_id,version from sellerpiece_r335_20261027.automation_v3_listings where tenant_id=p_tenant order by product_id limit 10001) v;
 if (select count(*) from jsonb_object_keys(versions))>10000 then raise exception 'Listing capacity exceeded';end if;
 result:=jsonb_build_object('state',s,'generation',h.generation,'configVersion',h.config_version,'listingVersions',versions,
 'financialRevisions',(select coalesce(jsonb_object_agg(entity_id,revision),'{}') from
 (select m.entity_id,max(coalesce((v.data->'financial'->>'revision')::bigint,(v.data->>'reviewedRevision')::bigint,0)) revision
 from sellerpiece_r335_20261027.automation_v3_records m join sellerpiece_r335_20261027.automation_v3_records v on v.tenant_id=m.tenant_id and v.entity_id=m.entity_id and v.kind in ('models','modelHistory')
 where m.tenant_id=p_tenant and m.kind='models' and coalesce(m.data->'financial','null'::jsonb)='null'::jsonb group by m.entity_id) revisions));
 if octet_length(result::text)>33554432 then raise exception 'Current state capacity exceeded';end if;
 return result;
end $$;
revoke all on function sellerpiece_r335_20261027.automation_v3_snapshot(uuid,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.automation_v3_snapshot(uuid,uuid) to service_role;
-- Decision contexts contain exact selected histories and all global daily
-- successes. Capacity rejects, never truncates decision evidence. Global PPC
-- entities remain bounded and intact for aggregate budget validation.
create function sellerpiece_r335_20261027.automation_v3_decision_context(p_tenant uuid,p_actor uuid,p_products text[],p_now timestamptz,p_config_only boolean default false) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r335_20261027.automation_v3_control; s jsonb; k text; records jsonb; rows jsonb; products jsonb; orders jsonb; costs jsonb; prefs jsonb; versions jsonb; account jsonb; day date; result jsonb; campaigns jsonb;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,false);
 if p_now is null or p_products is null or cardinality(p_products)>100 or cardinality(p_products)<>(select count(distinct x) from unnest(p_products) x)
 or exists(select 1 from unnest(p_products) x where x is null or length(x) not between 1 and 200) then raise exception 'Invalid selected listings';end if;
 select * into strict h from sellerpiece_r335_20261027.automation_v3_control where tenant_id=p_tenant and active for share;
 select data into prefs from sellerpiece_r335_20261027.preferences where tenant_id=p_tenant;
 prefs:=coalesce(prefs,'{"timezone":"Asia/Calcutta","businessName":"Seller workspace","lowStockDays":30}'::jsonb);
 day:=(p_now at time zone coalesce(prefs->>'timezone','Asia/Calcutta'))::date;
 select coalesce(jsonb_agg(data order by id),'[]') into products from sellerpiece_r335_20261027.products where tenant_id=p_tenant and id=any(p_products);
 if jsonb_array_length(products)<>cardinality(p_products) then raise exception 'Listing unavailable';end if;
 select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'id',id,'version',version,'data',data) order by sequence),'[]') into records from
 (select * from sellerpiece_r335_20261027.automation_v3_records where tenant_id=p_tenant and not p_config_only and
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
 (select id,order_date,data from sellerpiece_r335_20261027.orders where tenant_id=p_tenant and data->>'productId'=any(p_products) and order_date between day-179 and least(day,(p_now at time zone 'UTC')::date) order by order_date,id limit 10001) o;
 if jsonb_array_length(orders)>10000 then raise exception 'Order context capacity exceeded';end if;
 select coalesce(jsonb_agg(jsonb_build_object('productId',product_id,'date',effective_date,'cost',unit_cost,'currency',currency)),'[]') into costs from
 (select * from sellerpiece_r335_20261027.cost_history where tenant_id=p_tenant and product_id=any(p_products) order by product_id,effective_date limit 10001) c;
 if jsonb_array_length(costs)>10000 then raise exception 'Cost context capacity exceeded';end if;
 select coalesce(jsonb_agg(jsonb_build_object('productId',product_id,'version',version) order by product_id),'[]') into versions from sellerpiece_r335_20261027.automation_v3_listings where tenant_id=p_tenant and product_id=any(p_products);
 if jsonb_array_length(versions)<>cardinality(p_products) then raise exception 'Listing version unavailable';end if;
 select jsonb_build_object('sellerId',seller_id,'marketplace',marketplace,'revision',updated_at) into account from sellerpiece_r335_20261027_private.credentials where tenant_id=p_tenant and provider='sp' and seller_id is not null;
 -- Preserve global same-currency daily spend even when approving one campaign.
 -- Selected campaign budgets also need the complete supported 90-day window.
 select coalesce(jsonb_agg(data order by id),'[]') into campaigns from
 (select c.id,c.data||jsonb_build_object('daily',(select coalesce(jsonb_agg(d order by d->>'date'),'[]')
 from jsonb_array_elements(coalesce(c.data->'daily','[]'::jsonb)) d
 where d->>'date'=(p_now at time zone 'UTC')::date::text or
 (c.id in (select value->>'id' from jsonb_array_elements(s->'campaigns') where value->>'productId'=any(p_products))
 and d->>'date' between ((p_now at time zone 'UTC')::date-89)::text and (p_now at time zone 'UTC')::date::text))) data
 from sellerpiece_r335_20261027.campaigns c where c.tenant_id=p_tenant and not p_config_only order by c.id limit 10001) c;
 if jsonb_array_length(campaigns)>10000 then raise exception 'Campaign context capacity exceeded';end if;
 result:=jsonb_build_object('generation',h.generation,'configVersion',h.config_version,'listingVersions',versions,'records',records,
 'workspace',jsonb_build_object('version',1,'mode','live','tenantId',p_tenant,'products',products,'orders',orders,'costPeriods',costs,'preferences',prefs,'repricerAccount',account,
 'events','[]'::jsonb,'expenses','[]'::jsonb,'campaigns',campaigns,'purchaseOrders','[]'::jsonb,'dismissedAlerts','[]'::jsonb,'updatedAt',null,'automation',s),
 'usedRules',(select coalesce(jsonb_agg(r.id),'[]') from sellerpiece_r335_20261027.automation_v3_records r where r.tenant_id=p_tenant and r.kind='rules' and not p_config_only and
 exists(select 1 from sellerpiece_r335_20261027.automation_v3_records a where a.tenant_id=p_tenant and
 ((a.kind='assignments' and a.data->'ruleIds' ? r.id) or (a.kind='proposals' and a.data->>'ruleId'=r.id and a.data->>'status'='Recommended')))));
 if octet_length(result::text)>4194304 then raise exception 'Decision context capacity exceeded';end if;
 return result;
end $$;
-- Pin the exact generation used for global counters and approvals before the
-- original atomic CAS/receipt commit. Independent listing edits retain their
-- existing per-listing concurrency semantics.
create function sellerpiece_r335_20261027.automation_v3_decision_commit(p_tenant uuid,p_actor uuid,p_event uuid,p_intent jsonb,p_generation bigint,p_config_version bigint,p_versions jsonb,p_changes jsonb,p_config jsonb default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r335_20261027.automation_v3_control; replay jsonb;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant::text,0));
 select * into strict h from sellerpiece_r335_20261027.automation_v3_control where tenant_id=p_tenant and active for update;
 replay:=sellerpiece_r335_20261027.automation_v3_replay(p_tenant,p_actor,p_event,p_intent);
 if replay is not null then return replay;end if;
 if h.generation is distinct from p_generation then raise exception 'Decision inputs changed; reload';end if;
 return sellerpiece_r335_20261027.automation_v3_commit(p_tenant,p_actor,p_event,p_intent,p_config_version,p_versions,p_changes,p_config);
end $$;
revoke all on function sellerpiece_r335_20261027.automation_v3_decision_context(uuid,uuid,text[],timestamptz,boolean),sellerpiece_r335_20261027.automation_v3_decision_commit(uuid,uuid,uuid,jsonb,bigint,bigint,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.automation_v3_decision_context(uuid,uuid,text[],timestamptz,boolean),sellerpiece_r335_20261027.automation_v3_decision_commit(uuid,uuid,uuid,jsonb,bigint,bigint,jsonb,jsonb,jsonb) to service_role;
-- Configuration audit events are not SKU decisions. All actual repricer
-- decisions retain the original SKU-version, immutable-history and CAS guards.
create or replace function sellerpiece_r335_20261027.automation_v3_commit(p_tenant uuid,p_actor uuid,p_event uuid,p_intent jsonb,p_config_version bigint,p_versions jsonb,p_changes jsonb,p_config jsonb default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r335_20261027.automation_v3_control; receipt sellerpiece_r335_20261027.automation_v3_receipts; intent_hash text; r jsonb; current_row sellerpiece_r335_20261027.automation_v3_records;
 key text; entity text; parent_module text; v_kind text; expected bigint; actual bigint; changed int:=0; global_change boolean:=false;
 before_changes int; touched text[]:='{}'; output jsonb:='[]'; versions jsonb; response jsonb;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,true);
 if p_event is null or p_intent is null or octet_length(p_intent::text)>262144 or jsonb_typeof(p_versions) is distinct from 'array' or jsonb_typeof(p_changes) is distinct from 'array'
 or octet_length(jsonb_build_object('intent',p_intent,'versions',p_versions,'changes',p_changes,'config',p_config)::text)>2097152 or octet_length(p_versions::text)>65536 or jsonb_array_length(p_versions)>100 or jsonb_array_length(p_changes)>1000 or octet_length(p_changes::text)>2097152 then raise exception 'Invalid bounded mutation';end if;
 intent_hash:=encode(sha256(convert_to(jsonb_build_object('actor',p_actor,'intent',p_intent)::text,'UTF8')),'hex');
 select * into strict h from sellerpiece_r335_20261027.automation_v3_control where tenant_id=p_tenant and active for update;
 select * into receipt from sellerpiece_r335_20261027.automation_v3_receipts where tenant_id=p_tenant and id=p_event;
 if found then
 if receipt.intent_hash is distinct from intent_hash then raise exception 'Idempotency intent changed';end if;
 return receipt.response;
 end if;
 if h.config_version is distinct from p_config_version then raise exception 'Configuration changed; reload';end if;
 if exists(select 1 from jsonb_array_elements(p_versions) x group by x->>'productId' having count(*)>1) or exists(select 1 from jsonb_array_elements(p_changes) x group by x->>'kind',x->>'id' having count(*)>1) then raise exception 'Duplicate mutation key';end if;
 for r in select value from jsonb_array_elements(p_versions) order by value->>'productId' loop
 if r->>'productId' is null or length(r->>'productId') not between 1 and 200 then raise exception 'Invalid bounded listing key';end if;
 select version into actual from sellerpiece_r335_20261027.automation_v3_listings where tenant_id=p_tenant and product_id=r->>'productId' for update;
 if not found or actual is distinct from (r->>'version')::bigint or not exists(select 1 from sellerpiece_r335_20261027.products where tenant_id=p_tenant and id=r->>'productId') then raise exception 'Listing changed or unavailable';end if;
 end loop;
 if p_config is not null then
 if jsonb_typeof(p_config) is distinct from 'object' or octet_length(p_config::text)>262144 or p_config ?| array['revision','rules','assignments','models','observations','executions','proposals','approvals','modelHistory','campaigns','adGroups','targets','searchTerms','ppcRules'] then raise exception 'Invalid configuration';end if;
 global_change:=p_config is distinct from h.config;
 end if;
 for r in select value from jsonb_array_elements(p_changes) order by case when value->>'kind'='modelHistory' then 0 else 1 end,value->>'kind',value->>'id' loop
 v_kind:=r->>'kind';key:=r->>'id';expected:=(r->>'expectedVersion')::bigint;before_changes:=changed;
 if v_kind is null or v_kind not in ('rules','assignments','models','modelHistory','observations','campaigns','adGroups','targets','searchTerms','ppcRules','proposals','executions','approvals') then raise exception 'Invalid record kind';end if;
 if key is null or length(key) not between 1 and 200 or expected is null or expected<0 then raise exception 'Invalid record version or key';end if;
 select * into current_row from sellerpiece_r335_20261027.automation_v3_records where tenant_id=p_tenant and automation_v3_records.kind=v_kind and id=key for update;
 actual:=case when found then current_row.version else 0 end;
 if r->'data' is null or r->'data'='null'::jsonb then
 if v_kind in ('models','modelHistory','observations','executions','approvals','proposals') then raise exception 'Immutable history';end if;
 if actual is distinct from expected then raise exception 'Record changed';end if;
 if actual>0 then
 entity:=current_row.entity_id;
 if v_kind in ('assignments','models') and not exists(select 1 from jsonb_array_elements(p_versions) v where v->>'productId'=entity) then raise exception 'Listing version required';end if;
 delete from sellerpiece_r335_20261027.automation_v3_records where tenant_id=p_tenant and automation_v3_records.kind=v_kind and id=key;
 changed:=changed+1;output:=output||jsonb_build_array(jsonb_build_object('kind',v_kind,'id',key,'deleted',true));
 if v_kind in ('assignments','models') then touched:=array_append(touched,entity);end if;
 end if;
 else
 if jsonb_typeof(r->'data') is distinct from 'object' or octet_length((r->'data')::text)>262144 then raise exception 'Invalid record data';end if;
 if v_kind in ('proposals','executions') and r->'data' ? 'productId' and r->'data' ? 'entityId' and r->'data'->>'productId' is distinct from r->'data'->>'entityId' then raise exception 'Conflicting record identity';end if;
 entity:=case when v_kind in ('proposals','executions') then r->'data'->>'entityId' else r->'data'->>'productId' end;
 if v_kind='approvals' and actual=0 then
 select x.entity_id,x.data->>'module' into entity,parent_module from sellerpiece_r335_20261027.automation_v3_records x where x.tenant_id=p_tenant and x.kind='proposals' and x.id=r->'data'->>'proposalId';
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
 insert into sellerpiece_r335_20261027.automation_v3_records as target(tenant_id,kind,id,entity_id,version,data) values(p_tenant,v_kind,key,entity,actual+1,r->'data')
 on conflict(tenant_id,kind,id) do update set version=excluded.version,data=excluded.data,entity_id=excluded.entity_id;
 changed:=changed+1;output:=output||jsonb_build_array(jsonb_build_object('kind',v_kind,'id',key,'data',r->'data','version',actual+1));
 if v_kind in ('assignments','models','observations') then touched:=array_append(touched,entity);end if;
 end if;
 end if;
 if changed>before_changes and v_kind in ('rules','campaigns','adGroups','targets','searchTerms','ppcRules') then global_change:=true;end if;
 end loop;
 -- Only actual input changes invalidate a SKU; proposal/status history is not input.
 update sellerpiece_r335_20261027.automation_v3_listings set version=version+1 where tenant_id=p_tenant and product_id=any(touched);
 update sellerpiece_r335_20261027.automation_v3_control set config=coalesce(p_config,config),config_version=config_version+case when global_change then 1 else 0 end,
 generation=generation+case when changed>0 or global_change then 1 else 0 end,
 collections=(select array_agg(distinct k) from unnest(collections||(select coalesce(array_agg(distinct value->>'kind'),'{}') from jsonb_array_elements(p_changes))) k)
 where tenant_id=p_tenant returning * into h;
 select coalesce(jsonb_object_agg(product_id,version),'{}') into versions from sellerpiece_r335_20261027.automation_v3_listings where tenant_id=p_tenant and product_id in(select value->>'productId' from jsonb_array_elements(p_versions));
 response:=jsonb_build_object('version',3,'generation',h.generation,'configVersion',h.config_version,'listingVersions',versions,'changes',output,'changedRows',changed,'config',case when global_change then h.config else null end);
 insert into sellerpiece_r335_20261027.automation_v3_receipts(tenant_id,id,intent_hash,response) values(p_tenant,p_event,intent_hash,response);
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_v3_mutation',p_event::text);
 return response;
end $$;
commit;

-- Source 20261024144920_automation_v325_loading.sql
begin;
-- UI bootstrap: current shared state, lightweight catalog metadata stays in the
-- existing workspace loader. Financial/offer bodies are listing-detail reads.
create function sellerpiece_r335_20261027.automation_v3_bootstrap(p_tenant uuid,p_actor uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r335_20261027.automation_v3_control; s jsonb; k text; rows jsonb; versions jsonb; result jsonb;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,false);
 select * into strict h from sellerpiece_r335_20261027.automation_v3_control where tenant_id=p_tenant and active for share;
 s:=h.config||jsonb_build_object('revision',h.generation,'modelHistory','[]'::jsonb,'approvals','[]'::jsonb,'observations','[]'::jsonb,'models','[]'::jsonb);
 foreach k in array array['rules','assignments','campaigns','adGroups','targets','searchTerms','ppcRules'] loop
  select coalesce(jsonb_agg(data order by sequence),'[]') into rows from
   (select data,sequence from sellerpiece_r335_20261027.automation_v3_records where tenant_id=p_tenant and kind=k order by sequence limit 10001) r;
  if jsonb_array_length(rows)>10000 then raise exception 'Current state capacity exceeded';end if;
  s:=s||jsonb_build_object(k,rows);
 end loop;
 -- PPC only consumes legacy flat estimates. Preserve their exact fields and
 -- invalidated confirmation, never make an omitted reviewed model actionable.
 select coalesce(jsonb_agg((data-'financial')||jsonb_build_object('reviewedRevision',greatest(coalesce((data->'financial'->>'revision')::bigint,0),coalesce((data->>'reviewedRevision')::bigint,0))) order by sequence),'[]') into rows from
 (select m.data,m.sequence from sellerpiece_r335_20261027.automation_v3_records m where m.tenant_id=p_tenant and m.kind='models'
 and exists(select 1 from sellerpiece_r335_20261027.automation_v3_records c where c.tenant_id=p_tenant and c.kind='campaigns' and c.data->>'productId'=m.entity_id) order by m.sequence limit 10001) m;
 if jsonb_array_length(rows)>10000 then raise exception 'Model capacity exceeded';end if;
 s:=s||jsonb_build_object('models',rows);
 foreach k in array array['proposals','executions'] loop
  select coalesce(jsonb_agg(data order by sequence),'[]') into rows from
   (select data,sequence from sellerpiece_r335_20261027.automation_v3_records where tenant_id=p_tenant and kind=k order by sequence desc limit 50) r;
  s:=s||jsonb_build_object(k,rows);
 end loop;
 select coalesce(jsonb_object_agg(product_id,version),'{}') into versions from
 (select product_id,version from sellerpiece_r335_20261027.automation_v3_listings where tenant_id=p_tenant order by product_id limit 10001) v;
 if (select count(*) from jsonb_object_keys(versions))>10000 then raise exception 'Listing capacity exceeded';end if;
 result:=jsonb_build_object('state',s,'generation',h.generation,'configVersion',h.config_version,'listingVersions',versions,'details','lazy','actorId',p_actor);
 if octet_length(result::text)>4194304 then raise exception 'Bootstrap capacity exceeded';end if;
 return result;
end $$;
create function sellerpiece_r335_20261027.automation_v3_details(p_tenant uuid,p_actor uuid,p_products text[]) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare h sellerpiece_r335_20261027.automation_v3_control; models jsonb; observations jsonb; versions jsonb; result jsonb;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,false);
 if p_products is null or cardinality(p_products)<1 or cardinality(p_products)>100
 or cardinality(p_products)<>(select count(distinct x) from unnest(p_products) x) then raise exception 'Invalid detail selection (1-100 listings)';end if;
 select * into strict h from sellerpiece_r335_20261027.automation_v3_control where tenant_id=p_tenant and active for share;
 select coalesce(jsonb_object_agg(product_id,version),'{}') into versions from sellerpiece_r335_20261027.automation_v3_listings where tenant_id=p_tenant and product_id=any(p_products);
 if (select count(*) from jsonb_object_keys(versions))<>cardinality(p_products)
 or (select count(*) from sellerpiece_r335_20261027.products where tenant_id=p_tenant and id=any(p_products))<>cardinality(p_products) then raise exception 'Listing unavailable';end if;
 select coalesce(jsonb_agg(data order by entity_id),'[]') into models from sellerpiece_r335_20261027.automation_v3_records where tenant_id=p_tenant and kind='models' and entity_id=any(p_products);
 select coalesce(jsonb_agg(data order by entity_id),'[]') into observations from
 (select distinct on(entity_id) data,entity_id from sellerpiece_r335_20261027.automation_v3_records where tenant_id=p_tenant and kind='observations' and entity_id=any(p_products)
 order by entity_id,(data->>'observedAt')::timestamptz desc nulls last,id desc) o;
 result:=jsonb_build_object('tenantId',p_tenant,'actorId',p_actor,'state',jsonb_build_object('models',models,'observations',observations),
 'generation',h.generation,'configVersion',h.config_version,'listingVersions',versions,
 'financialRevisions',(select coalesce(jsonb_object_agg(entity_id,revision),'{}') from
 (select entity_id,max(coalesce((data->'financial'->>'revision')::bigint,(data->>'reviewedRevision')::bigint,0)) revision
 from sellerpiece_r335_20261027.automation_v3_records where tenant_id=p_tenant and entity_id=any(p_products) and kind in ('models','modelHistory') group by entity_id) revisions));
 if octet_length(result::text)>4194304 then raise exception 'Detail capacity exceeded';end if;
 return result;
end $$;
revoke all on function sellerpiece_r335_20261027.automation_v3_bootstrap(uuid,uuid),sellerpiece_r335_20261027.automation_v3_details(uuid,uuid,text[]) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.automation_v3_bootstrap(uuid,uuid),sellerpiece_r335_20261027.automation_v3_details(uuid,uuid,text[]) to service_role;
commit;

-- Source 20261026055843_automation_v325_recovery.sql
begin;
-- Server-only durable intent. Browser recovery stores identifiers, never bodies.
create table if not exists sellerpiece_r335_20261027.automation_v325_operations (
 tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,
 id uuid not null, actor_id uuid not null references auth.users(id),
 payload jsonb, offers boolean not null default false, intent_hash text, action_type text,
 state text not null check(state in ('pending','completed','cancelled','expired')),
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default clock_timestamp()+interval '24 hours',
 primary key(tenant_id,id),
 check(state<>'pending' or (payload is not null and intent_hash is not null))
);
alter table sellerpiece_r335_20261027.automation_v325_operations enable row level security;
revoke all on sellerpiece_r335_20261027.automation_v325_operations from public,anon,authenticated,service_role;
grant select,insert,update on sellerpiece_r335_20261027.automation_v325_operations to service_role;
create index if not exists automation_v325_actor_pending on sellerpiece_r335_20261027.automation_v325_operations(tenant_id,actor_id,created_at) where state='pending';

create or replace function sellerpiece_r335_20261027.automation_v325_operation(p_tenant uuid,p_actor uuid,p_event uuid,p_resume boolean default false) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare o sellerpiece_r335_20261027.automation_v325_operations; r sellerpiece_r335_20261027.automation_v3_receipts; result jsonb;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,p_resume);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 select * into o from sellerpiece_r335_20261027.automation_v325_operations where tenant_id=p_tenant and id=p_event for update;
 if not found then return jsonb_build_object('eventId',p_event,'status','missing');end if;
 if o.actor_id<>p_actor then raise exception 'Operation unavailable';end if;
 select * into r from sellerpiece_r335_20261027.automation_v3_receipts where tenant_id=p_tenant and id=p_event;
 if found then
  if r.intent_hash is distinct from o.intent_hash then raise exception 'Idempotency intent changed';end if;
  return jsonb_build_object('eventId',p_event,'status','completed','actionType',o.action_type,'receipt',r.response);
 end if;
 if o.state='pending' and o.expires_at<=clock_timestamp() then
  update sellerpiece_r335_20261027.automation_v325_operations set state='expired',payload=null where tenant_id=p_tenant and id=p_event;
  o.state:='expired';
 end if;
 result:=jsonb_build_object('eventId',p_event,'status',o.state,'actionType',o.action_type,'offers',o.offers,'createdAt',o.created_at);
 if p_resume and o.state='pending' then result:=result||jsonb_build_object('payload',o.payload);end if;
 return result;
end $$;

create or replace function sellerpiece_r335_20261027.automation_v325_prepare(p_tenant uuid,p_actor uuid,p_event uuid,p_payload jsonb,p_offers boolean default false) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare o sellerpiece_r335_20261027.automation_v325_operations; hash text;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 -- The existing bounded writer locks this header before its receipt. Share its
 -- lock even for unknown IDs, so cancellation cannot race an absent operation.
 perform 1 from sellerpiece_r335_20261027.automation_v3_control where tenant_id=p_tenant and active for update;
 if not found then raise exception 'Normalized authority unavailable';end if;
 if p_event is null or p_payload is null or jsonb_typeof(p_payload)<>'object' or p_offers is null
 or p_payload->>'eventId' is distinct from p_event::text or octet_length(p_payload::text)>262144 then raise exception 'Invalid operation payload';end if;
 hash:=encode(sha256(convert_to(jsonb_build_object('actor',p_actor,'intent',(p_payload-'eventId')||case when p_offers then '{"operation":"observation"}'::jsonb else '{}'::jsonb end)::text,'UTF8')),'hex');
 select * into o from sellerpiece_r335_20261027.automation_v325_operations where tenant_id=p_tenant and id=p_event for update;
 if found then
  if o.actor_id<>p_actor then raise exception 'Operation unavailable';end if;
  if o.state in ('cancelled','expired') then raise exception 'Operation %',o.state;end if;
  if o.intent_hash is distinct from hash or o.offers<>p_offers then raise exception 'Idempotency intent changed';end if;
  return sellerpiece_r335_20261027.automation_v325_operation(p_tenant,p_actor,p_event,true);
 end if;
 if exists(select 1 from sellerpiece_r335_20261027.automation_v3_receipts where tenant_id=p_tenant and id=p_event) then raise exception 'Operation event unavailable';end if;
 -- Bounded cleanup keeps expired request bodies out of pending discovery.
 update sellerpiece_r335_20261027.automation_v325_operations set state='expired',payload=null where tenant_id=p_tenant and id in
 (select id from sellerpiece_r335_20261027.automation_v325_operations where tenant_id=p_tenant and actor_id=p_actor and state='pending' and expires_at<=clock_timestamp() order by created_at limit 100);
 -- Stopping remains available even when another device fills the recovery queue.
 if p_payload->'action' is distinct from '{"type":"stop"}'::jsonb and
 (select count(*) from sellerpiece_r335_20261027.automation_v325_operations where tenant_id=p_tenant and actor_id=p_actor and state='pending')>=50 then raise exception 'Pending operation capacity exceeded';end if;
 insert into sellerpiece_r335_20261027.automation_v325_operations(tenant_id,id,actor_id,payload,offers,intent_hash,state,action_type) values(p_tenant,p_event,p_actor,p_payload,p_offers,hash,'pending',p_payload->'action'->>'type');
 return sellerpiece_r335_20261027.automation_v325_operation(p_tenant,p_actor,p_event,true);
end $$;

create or replace function sellerpiece_r335_20261027.automation_v325_cancel(p_tenant uuid,p_actor uuid,p_event uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare o sellerpiece_r335_20261027.automation_v325_operations;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 perform 1 from sellerpiece_r335_20261027.automation_v3_control where tenant_id=p_tenant for update;
 if not found then raise exception 'Normalized authority unavailable';end if;
 select * into o from sellerpiece_r335_20261027.automation_v325_operations where tenant_id=p_tenant and id=p_event for update;
 if found then
  if o.actor_id<>p_actor then raise exception 'Operation unavailable';end if;
  if exists(select 1 from sellerpiece_r335_20261027.automation_v3_receipts where tenant_id=p_tenant and id=p_event) then return sellerpiece_r335_20261027.automation_v325_operation(p_tenant,p_actor,p_event,false);end if;
  if o.state='pending' then
   update sellerpiece_r335_20261027.automation_v325_operations set state='cancelled',payload=null where tenant_id=p_tenant and id=p_event;
   insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_v325_cancelled',p_event::text);
  end if;
 else
  if exists(select 1 from sellerpiece_r335_20261027.automation_v3_receipts where tenant_id=p_tenant and id=p_event) then raise exception 'Operation event unavailable';end if;
  insert into sellerpiece_r335_20261027.automation_v325_operations(tenant_id,id,actor_id,state) values(p_tenant,p_event,p_actor,'cancelled');
  insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_v325_cancelled',p_event::text);
 end if;
 return sellerpiece_r335_20261027.automation_v325_operation(p_tenant,p_actor,p_event,false);
end $$;

create or replace function sellerpiece_r335_20261027.automation_v325_pending(p_tenant uuid,p_actor uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,false);
 return (select coalesce(jsonb_agg(jsonb_build_object('eventId',id,'offers',offers,'createdAt',created_at,'status',case when expires_at<=clock_timestamp() then 'expired' else state end) order by created_at),'[]') from
 (select * from sellerpiece_r335_20261027.automation_v325_operations where tenant_id=p_tenant and actor_id=p_actor and state='pending' order by created_at limit 50) o);
end $$;

-- Existing writers insert the receipt in the same transaction as every effect.
-- Retain this guard during API rollback: a late legacy request must stay fenced.
create or replace function sellerpiece_r335_20261027_private.automation_v325_receipt_guard() returns trigger
language plpgsql security invoker set search_path='' as $$
declare o sellerpiece_r335_20261027.automation_v325_operations;
begin
 select * into o from sellerpiece_r335_20261027.automation_v325_operations where tenant_id=new.tenant_id and id=new.id for update;
 if not found then return new;end if;
 if o.state<>'pending' then raise exception 'Operation %',o.state;end if;
 if o.expires_at<=clock_timestamp() then raise exception 'Operation expired';end if;
 if o.intent_hash is distinct from new.intent_hash then raise exception 'Idempotency intent changed';end if;
 update sellerpiece_r335_20261027.automation_v325_operations set state='completed',payload=null where tenant_id=new.tenant_id and id=new.id;
 return new;
end $$;
do $$ begin
 if not exists(select 1 from pg_catalog.pg_trigger where tgrelid='sellerpiece_r335_20261027.automation_v3_receipts'::regclass and tgname='automation_v325_receipt_guard') then
  create trigger automation_v325_receipt_guard before insert on sellerpiece_r335_20261027.automation_v3_receipts for each row execute function sellerpiece_r335_20261027_private.automation_v325_receipt_guard();
 end if;
end $$;
revoke all on function sellerpiece_r335_20261027_private.automation_v325_receipt_guard() from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027_private.automation_v325_receipt_guard() to service_role;
revoke all on function sellerpiece_r335_20261027.automation_v325_prepare(uuid,uuid,uuid,jsonb,boolean),sellerpiece_r335_20261027.automation_v325_operation(uuid,uuid,uuid,boolean),sellerpiece_r335_20261027.automation_v325_cancel(uuid,uuid,uuid),sellerpiece_r335_20261027.automation_v325_pending(uuid,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.automation_v325_prepare(uuid,uuid,uuid,jsonb,boolean),sellerpiece_r335_20261027.automation_v325_operation(uuid,uuid,uuid,boolean),sellerpiece_r335_20261027.automation_v325_cancel(uuid,uuid,uuid),sellerpiece_r335_20261027.automation_v325_pending(uuid,uuid) to service_role;
commit;

-- Source 20261026092155_automation_v325_invalidation_batching.sql
begin;
-- Profiled bulk product UPDATE only. Other inputs retain their existing guards.
-- Transition tables retain all updated rows. Stable keys are incremented once;
-- key/tenant moves continue through the original row guard (old and new scope).
-- A moved key can overlap another row's old/new key. Record only those rare
-- moves in owner-only transactional scratch, then exclude every moved key.
-- Successful statements delete their scratch; statement/transaction failure
-- rolls it back. Trigger depth keeps nested statements independent.
create table sellerpiece_r335_20261027_private.automation_v325_moved_products(
 transaction_id xid8 not null,depth int not null,tenant_id uuid not null,product_id text not null,
 primary key(transaction_id,depth,tenant_id,product_id)
);
alter table sellerpiece_r335_20261027_private.automation_v325_moved_products enable row level security;
revoke all on sellerpiece_r335_20261027_private.automation_v325_moved_products from public,anon,authenticated,service_role;
create function sellerpiece_r335_20261027_private.automation_v325_capture_product_move() returns trigger
language plpgsql security definer set search_path='' as $$begin
 insert into sellerpiece_r335_20261027_private.automation_v325_moved_products values
 (pg_current_xact_id(),pg_trigger_depth(),old.tenant_id,old.id),(pg_current_xact_id(),pg_trigger_depth(),new.tenant_id,new.id) on conflict do nothing;
 return new;
end $$;
revoke all on function sellerpiece_r335_20261027_private.automation_v325_capture_product_move() from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027_private.automation_v325_capture_product_move() to service_role;
create function sellerpiece_r335_20261027_private.automation_v325_product_update() returns trigger
language plpgsql security definer set search_path='' as $$
declare tenant uuid;
begin
 for tenant in select distinct n.tenant_id from new_rows n join old_rows o on o.tenant_id=n.tenant_id and o.id=n.id
 where not exists(select 1 from sellerpiece_r335_20261027_private.automation_v325_moved_products m where m.transaction_id=pg_current_xact_id() and m.depth=pg_trigger_depth() and m.tenant_id=n.tenant_id and m.product_id=n.id) order by n.tenant_id loop
  -- Keep activation serialization even when there is no active header.
  perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||tenant::text,0));
  if current_setting('role',true) in ('anon','authenticated') and not exists(
   select 1 from sellerpiece_r335_20261027.memberships m join sellerpiece_r335_20261027.account_profiles a on a.user_id=m.user_id
   where m.tenant_id=tenant and m.user_id=(select auth.uid()) and m.role in ('owner','admin') and a.approval='approved' and (select sellerpiece_r335_20261027_private.active_seller_session())) then raise exception 'Workspace access denied';end if;
  perform 1 from sellerpiece_r335_20261027.automation_v3_control where tenant_id=tenant and active for update;
  if not found then continue;end if;
  insert into sellerpiece_r335_20261027.automation_v3_listings as target(tenant_id,product_id,version)
  select tenant,n.id,1 from new_rows n join old_rows o on o.tenant_id=n.tenant_id and o.id=n.id where n.tenant_id=tenant
  and not exists(select 1 from sellerpiece_r335_20261027_private.automation_v325_moved_products m where m.transaction_id=pg_current_xact_id() and m.depth=pg_trigger_depth() and m.tenant_id=n.tenant_id and m.product_id=n.id) order by n.id
  on conflict(tenant_id,product_id) do update set version=target.version+1;
 end loop;
 delete from sellerpiece_r335_20261027_private.automation_v325_moved_products where transaction_id=pg_current_xact_id() and depth=pg_trigger_depth();
 return null;
end $$;
revoke all on function sellerpiece_r335_20261027_private.automation_v325_product_update() from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027_private.automation_v325_product_update() to service_role;
drop trigger automation_v3_product_input on sellerpiece_r335_20261027.products;
create trigger automation_v3_product_input after insert or delete on sellerpiece_r335_20261027.products for each row execute function sellerpiece_r335_20261027_private.automation_v3_invalidate();
create trigger automation_v325_product_capture after update on sellerpiece_r335_20261027.products for each row
when(old.tenant_id is distinct from new.tenant_id or old.id is distinct from new.id) execute function sellerpiece_r335_20261027_private.automation_v325_capture_product_move();
create trigger automation_v325_product_move after update on sellerpiece_r335_20261027.products for each row
when(old.tenant_id is distinct from new.tenant_id or old.id is distinct from new.id) execute function sellerpiece_r335_20261027_private.automation_v3_invalidate();
create trigger automation_v325_product_update after update on sellerpiece_r335_20261027.products referencing old table as old_rows new table as new_rows
for each statement execute function sellerpiece_r335_20261027_private.automation_v325_product_update();
commit;

-- Source 20261027074907_automation_r33_recommendation_jobs.sql
begin;
-- Dedicated capability role. No login or table access is granted by this migration.
do $$begin if not exists(select 1 from pg_roles where rolname='sellerpiece_recommendation_worker') then create role sellerpiece_recommendation_worker nologin;end if;end$$;
create table sellerpiece_r335_20261027.recommendation_job_policy (
 singleton boolean primary key default true check(singleton),
 chunk_size integer not null default 25 check(chunk_size between 1 and 25),
 max_active integer not null default 4 check(max_active between 1 and 4),
 max_queued integer not null default 20 check(max_queued between 1 and 20),
 max_failures integer not null default 5 check(max_failures between 1 and 5),
 lease_seconds integer not null default 60 check(lease_seconds between 5 and 120),
 backoff_seconds integer not null default 2 check(backoff_seconds between 1 and 60),
 max_history integer not null default 1000 check(max_history between 20 and 1000)
);
insert into sellerpiece_r335_20261027.recommendation_job_policy(singleton) values(true);
create table sellerpiece_r335_20261027.recommendation_jobs (
 tenant_id uuid not null references sellerpiece_r335_20261027.tenants(id) on delete cascade,
 logical_id uuid, retry_of uuid,
 id uuid not null default gen_random_uuid(), idempotency_key uuid not null,
 actor_id uuid not null references auth.users(id),
 semantics text not null check(semantics='independent_batches'),
 selection jsonb not null check(jsonb_typeof(selection)='array' and jsonb_array_length(selection) between 1 and 7500 and octet_length(selection::text)<=2097152),
 binding jsonb not null, config_version bigint not null check(config_version>=0),
 state text not null default 'queued' check(state in ('queued','processing','retry_wait','completed','failed','cancelled')),
 recommended integer not null default 0 check(recommended>=0), held integer not null default 0 check(held>=0),
 processed integer not null default 0 check(processed>=0 and processed<=jsonb_array_length(selection)),
 fence bigint not null default 0 check(fence>=0), owner uuid, lease_until timestamptz,
 attempts integer not null default 0 check(attempts>=0), failures integer not null default 0 check(failures>=0),
 last_failure text check(last_failure in ('transient','contention','interrupted','invalid_inputs','unauthorized','stopped','retry_exhausted')),
 next_attempt timestamptz not null default clock_timestamp(), last_claimed timestamptz,
 batch_event uuid not null default gen_random_uuid(), last_event uuid, checkpoint_events uuid[] not null default '{}' check(cardinality(checkpoint_events)<=7500 and cardinality(checkpoint_events)<=processed),
 created_at timestamptz not null default clock_timestamp(), updated_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,id),unique(tenant_id,idempotency_key),
 check((state='processing')=(owner is not null and lease_until is not null)),
 check(processed=recommended+held),
 check(state<>'completed' or processed=jsonb_array_length(selection))
);
create unique index recommendation_jobs_single_retry on sellerpiece_r335_20261027.recommendation_jobs(tenant_id,retry_of) where retry_of is not null;
create index recommendation_jobs_schedule on sellerpiece_r335_20261027.recommendation_jobs(next_attempt,last_claimed,created_at) where state in ('queued','retry_wait','processing');
create index recommendation_jobs_tenant_history on sellerpiece_r335_20261027.recommendation_jobs(tenant_id,created_at desc,id);
alter table sellerpiece_r335_20261027.recommendation_jobs enable row level security;
alter table sellerpiece_r335_20261027.recommendation_job_policy enable row level security;
revoke all on sellerpiece_r335_20261027.recommendation_jobs,sellerpiece_r335_20261027.recommendation_job_policy from public,anon,authenticated,service_role;
grant select,insert,update,delete on sellerpiece_r335_20261027.recommendation_jobs to service_role;
grant select,update on sellerpiece_r335_20261027.recommendation_job_policy to service_role;

create function sellerpiece_r335_20261027_private.recommendation_job_view(j sellerpiece_r335_20261027.recommendation_jobs) returns jsonb language sql stable security invoker set search_path='' set timezone='UTC' as $$
 select jsonb_build_object('id',j.id,'logicalId',coalesce(j.logical_id,j.id),'retryOf',j.retry_of,'state',j.state,'semantics',j.semantics,'total',jsonb_array_length(j.selection),'processed',j.processed,'recommended',j.recommended,'held',j.held,'attempts',j.attempts,'failures',j.failures,'failure',j.last_failure,'createdAt',j.created_at,'updatedAt',j.updated_at,'receipt',case when j.state='completed' then j.id else null end,'lastEvent',j.last_event,'checkpointCount',cardinality(j.checkpoint_events))
$$;
create function sellerpiece_r335_20261027.recommendation_job_submit(p_tenant uuid,p_actor uuid,p_key uuid,p_products text[],p_semantics text) returns jsonb language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare j sellerpiece_r335_20261027.recommendation_jobs; h sellerpiece_r335_20261027.automation_v3_control; selected jsonb; binding jsonb; policy sellerpiece_r335_20261027.recommendation_job_policy;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 if p_key is null or p_semantics is distinct from 'independent_batches' or p_products is null or cardinality(p_products) not between 1 and 7500 or cardinality(p_products)<>(select count(distinct x) from unnest(p_products) x) or exists(select 1 from unnest(p_products) x where x is null or length(x) not between 1 and 200) then raise exception 'Invalid job selection or semantics';end if;
 select * into j from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant and idempotency_key=p_key;
 if found then
 if j.actor_id<>p_actor or (select jsonb_agg(x order by x) from unnest(p_products) x) is distinct from (select jsonb_agg(x->>'productId' order by x->>'productId') from jsonb_array_elements(j.selection) x) then raise exception 'Job idempotency intent changed';end if;
 return sellerpiece_r335_20261027_private.recommendation_job_view(j);end if;
 select * into strict h from sellerpiece_r335_20261027.automation_v3_control where tenant_id=p_tenant and active for update;
 if coalesce((h.config->'repricer'->>'emergencyStop')::boolean,true) then raise exception 'Emergency stop active';end if;
 select * into strict policy from sellerpiece_r335_20261027.recommendation_job_policy;
 if (select count(*) from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant and state in ('queued','processing','retry_wait'))>=policy.max_queued then raise exception 'Job queue capacity exceeded';end if;
 if (select count(*) from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant)>=policy.max_history then raise exception 'Job history capacity exceeded';end if;
 if (select count(*) from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant and created_at>clock_timestamp()-interval '1 minute')>=10 then raise exception 'Job submission rate capacity exceeded';end if;
 select jsonb_agg(jsonb_build_object('productId',p.id,'version',v.version) order by p.id) into selected from sellerpiece_r335_20261027.products p join sellerpiece_r335_20261027.automation_v3_listings v on v.tenant_id=p.tenant_id and v.product_id=p.id where p.tenant_id=p_tenant and p.id=any(p_products);
 if jsonb_array_length(selected) is distinct from cardinality(p_products) then raise exception 'Listing unavailable';end if;
 if (select count(distinct (marketplace,currency)) from sellerpiece_r335_20261027.products where tenant_id=p_tenant and id=any(p_products))<>1 then raise exception 'Mixed marketplace or currency unavailable';end if;
 select jsonb_build_object('sellerId',c.seller_id,'accountRevision',c.updated_at,'marketplace',p.marketplace,'currency',p.currency) into binding from sellerpiece_r335_20261027_private.credentials c cross join sellerpiece_r335_20261027.products p where c.tenant_id=p_tenant and c.provider='sp' and c.seller_id is not null and p.tenant_id=p_tenant and p.id=p_products[1] and c.marketplace=p.marketplace;
 if binding is null then raise exception 'Account binding unavailable';end if;
 insert into sellerpiece_r335_20261027.recommendation_jobs(tenant_id,idempotency_key,actor_id,semantics,selection,binding,config_version) values(p_tenant,p_key,p_actor,p_semantics,selected,binding,h.config_version) returning * into j;
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'recommendation_job_queued',j.id::text);
 return sellerpiece_r335_20261027_private.recommendation_job_view(j);
end $$;
create function sellerpiece_r335_20261027.recommendation_job_status(p_tenant uuid,p_actor uuid,p_id uuid default null) returns jsonb language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare j sellerpiece_r335_20261027.recommendation_jobs;result jsonb;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,false);
 if p_id is not null then
 select * into j from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant and id=p_id;
 if not found then raise exception 'Job unavailable';end if;
 return sellerpiece_r335_20261027_private.recommendation_job_view(j);end if;
 select coalesce(jsonb_agg(sellerpiece_r335_20261027_private.recommendation_job_view(r) order by r.created_at desc),'[]') into result from (select * from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant order by (state in ('queued','processing','retry_wait')) desc,created_at desc,id limit 20) r;
 return result;
end $$;
create function sellerpiece_r335_20261027.recommendation_job_cancel(p_tenant uuid,p_actor uuid,p_id uuid) returns jsonb language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare j sellerpiece_r335_20261027.recommendation_jobs;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 select * into j from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant and id=p_id for update;
 if not found then raise exception 'Job unavailable';end if;
 if j.state in ('queued','processing','retry_wait') then
 update sellerpiece_r335_20261027.recommendation_jobs set state='cancelled',fence=fence+1,owner=null,lease_until=null,updated_at=clock_timestamp() where tenant_id=p_tenant and id=p_id returning * into j;
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'recommendation_job_cancelled',p_id::text);end if;
 return sellerpiece_r335_20261027_private.recommendation_job_view(j);
end $$;
revoke all on function sellerpiece_r335_20261027_private.recommendation_job_view(sellerpiece_r335_20261027.recommendation_jobs),sellerpiece_r335_20261027.recommendation_job_submit(uuid,uuid,uuid,text[],text),sellerpiece_r335_20261027.recommendation_job_status(uuid,uuid,uuid),sellerpiece_r335_20261027.recommendation_job_cancel(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027_private.recommendation_job_view(sellerpiece_r335_20261027.recommendation_jobs),sellerpiece_r335_20261027.recommendation_job_submit(uuid,uuid,uuid,text[],text),sellerpiece_r335_20261027.recommendation_job_status(uuid,uuid,uuid),sellerpiece_r335_20261027.recommendation_job_cancel(uuid,uuid,uuid) to service_role;
-- Private worker capabilities. Definer is intentional: worker has no direct
-- table/credential rights. Each wrapper derives actor/scope from the stored job.
alter table sellerpiece_r335_20261027.recommendation_jobs add column last_owner uuid, add column last_checkpoint_hash text;
create function sellerpiece_r335_20261027_private.recommendation_job_claim(p_owner uuid) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare j sellerpiece_r335_20261027.recommendation_jobs; policy sellerpiece_r335_20261027.recommendation_job_policy; n integer;
begin
 if p_owner is null then raise exception 'Invalid worker identity';end if;
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:r33:scheduler',0));
 select * into strict policy from sellerpiece_r335_20261027.recommendation_job_policy;
 if (select count(*) from sellerpiece_r335_20261027.recommendation_jobs where state='processing' and lease_until>clock_timestamp())>=policy.max_active then return null;end if;
 for n in 1..20 loop
 select * into j from sellerpiece_r335_20261027.recommendation_jobs q where
 ((q.state in ('queued','retry_wait') and q.next_attempt<=clock_timestamp()) or (q.state='processing' and q.lease_until<=clock_timestamp()))
 and not exists(select 1 from sellerpiece_r335_20261027.recommendation_jobs a where a.tenant_id=q.tenant_id and a.state='processing' and a.lease_until>clock_timestamp())
 order by (select max(turn.last_claimed) from sellerpiece_r335_20261027.recommendation_jobs turn where turn.tenant_id=q.tenant_id) nulls first,q.last_claimed nulls first,q.created_at,q.id limit 1;
 if not found then return null;end if;
 -- Same tenant-before-job lock ordering as cancel, stop and commit.
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||j.tenant_id,0));
 select * into strict j from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=j.tenant_id and id=j.id for update;
 if j.state not in ('queued','retry_wait','processing') then continue;end if;
 if (j.state='processing' and j.lease_until>clock_timestamp()) or (j.state in ('queued','retry_wait') and j.next_attempt>clock_timestamp()) or exists(select 1 from sellerpiece_r335_20261027.recommendation_jobs a where a.tenant_id=j.tenant_id and a.id<>j.id and a.state='processing' and a.lease_until>clock_timestamp()) then continue;end if;
 if j.state='processing' then j.failures:=j.failures+1;end if;
 if j.failures>=policy.max_failures then
 update sellerpiece_r335_20261027.recommendation_jobs set state='failed',failures=j.failures,last_failure='retry_exhausted',owner=null,lease_until=null,fence=fence+1,updated_at=clock_timestamp() where tenant_id=j.tenant_id and id=j.id;continue;end if;
 update sellerpiece_r335_20261027.recommendation_jobs set state='processing',owner=p_owner,lease_until=clock_timestamp()+make_interval(secs=>policy.lease_seconds),fence=fence+1,attempts=attempts+1,failures=j.failures,last_failure=case when j.state='processing' then 'interrupted' else last_failure end,last_claimed=clock_timestamp(),updated_at=clock_timestamp() where tenant_id=j.tenant_id and id=j.id returning * into j;
 return jsonb_build_object('id',j.id,'tenant',j.tenant_id,'fence',j.fence,'owner',j.owner);
 end loop;return null;
end $$;

create function sellerpiece_r335_20261027_private.recommendation_job_owned(p_tenant uuid,p_id uuid,p_owner uuid,p_fence bigint) returns sellerpiece_r335_20261027.recommendation_jobs language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare j sellerpiece_r335_20261027.recommendation_jobs;h sellerpiece_r335_20261027.automation_v3_control;
begin
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 select * into j from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant and id=p_id for update;
 if not found or j.state<>'processing' or j.owner is distinct from p_owner or j.fence is distinct from p_fence or j.lease_until<=clock_timestamp() then raise exception 'Worker lease fenced';end if;
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(j.tenant_id,j.actor_id,true);
 select * into strict h from sellerpiece_r335_20261027.automation_v3_control where tenant_id=p_tenant and active for update;
 if coalesce((h.config->'repricer'->>'emergencyStop')::boolean,true) then raise exception 'Emergency stop active';end if;
 if h.config_version<>j.config_version then raise exception 'Job inputs changed';end if;
 if coalesce(h.config->'repricer'->>'mode','') not in ('Recommendations','Manual approval') then raise exception 'Job mode unavailable';end if;
 if not exists(select 1 from sellerpiece_r335_20261027_private.credentials c where c.tenant_id=p_tenant and c.provider='sp' and c.seller_id=j.binding->>'sellerId' and c.updated_at=(j.binding->>'accountRevision')::timestamptz and c.marketplace=j.binding->>'marketplace') then raise exception 'Job account binding changed';end if;
 return j;
end $$;
create function sellerpiece_r335_20261027_private.recommendation_job_context(p_tenant uuid,p_id uuid,p_owner uuid,p_fence bigint) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare j sellerpiece_r335_20261027.recommendation_jobs; batch jsonb; ids text[]; result jsonb; at_time timestamptz:=clock_timestamp();
begin
 j:=sellerpiece_r335_20261027_private.recommendation_job_owned(p_tenant,p_id,p_owner,p_fence);
 select jsonb_agg(x order by ordinal),array_agg(x->>'productId' order by ordinal) into batch,ids from jsonb_array_elements(j.selection) with ordinality a(x,ordinal) where ordinal>j.processed and ordinal<=j.processed+(select chunk_size from sellerpiece_r335_20261027.recommendation_job_policy);
 result:=sellerpiece_r335_20261027.automation_v3_decision_context(j.tenant_id,j.actor_id,ids,at_time);
 if result->'listingVersions' is distinct from batch then raise exception 'Job listing inputs changed';end if;
 return jsonb_build_object('context',result,'eventId',j.batch_event,'actor',j.actor_id,'now',at_time);
end $$;
create function sellerpiece_r335_20261027_private.recommendation_job_heartbeat(p_tenant uuid,p_id uuid,p_owner uuid,p_fence bigint) returns boolean language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare j sellerpiece_r335_20261027.recommendation_jobs;
begin
 j:=sellerpiece_r335_20261027_private.recommendation_job_owned(p_tenant,p_id,p_owner,p_fence);
 update sellerpiece_r335_20261027.recommendation_jobs set lease_until=clock_timestamp()+make_interval(secs=>(select lease_seconds from sellerpiece_r335_20261027.recommendation_job_policy)),updated_at=clock_timestamp() where tenant_id=p_tenant and id=p_id;
 return true;
end $$;
create function sellerpiece_r335_20261027_private.recommendation_job_checkpoint(p_tenant uuid,p_id uuid,p_owner uuid,p_fence bigint,p_event uuid,p_generation bigint,p_versions jsonb,p_changes jsonb) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare j sellerpiece_r335_20261027.recommendation_jobs;batch jsonb;ids jsonb;intent jsonb;receipt jsonb;size integer;
begin
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 select * into j from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant and id=p_id for update;
 if found and j.fence=p_fence and j.last_event=p_event and j.last_owner=p_owner then
 if j.last_checkpoint_hash is distinct from encode(sha256(convert_to(jsonb_build_array(p_generation,p_versions,p_changes)::text,'UTF8')),'hex') then raise exception 'Checkpoint replay intent changed';end if;
 return sellerpiece_r335_20261027_private.recommendation_job_view(j);end if;
 j:=sellerpiece_r335_20261027_private.recommendation_job_owned(p_tenant,p_id,p_owner,p_fence);
 if j.batch_event is distinct from p_event then raise exception 'Job checkpoint identity changed';end if;
 select jsonb_agg(x order by ordinal),jsonb_agg(x->>'productId' order by ordinal) into batch,ids from jsonb_array_elements(j.selection) with ordinality a(x,ordinal) where ordinal>j.processed and ordinal<=j.processed+(select chunk_size from sellerpiece_r335_20261027.recommendation_job_policy);
 size:=jsonb_array_length(batch);
 if p_versions is distinct from batch then raise exception 'Job checkpoint selection changed';end if;
 if p_changes is null or jsonb_typeof(p_changes)<>'array' or jsonb_array_length(p_changes)<>size*2 then raise exception 'Invalid recommendation changes';end if;
 if exists(select 1 from jsonb_array_elements(p_changes) x where coalesce(x->>'kind','') not in ('proposals','executions') or (x->>'expectedVersion')::bigint is distinct from 0 or x ? 'deleted' or x->'data'->>'module' is distinct from 'repricer' or coalesce(x->'data'->>'status','') not in ('Recommended','Rejected') or not coalesce(ids ? (x->'data'->>'entityId'),false) or coalesce(case when x->>'kind'='proposals' then x->'data'->>'field' else x->'data'->>'action' end,'')<>'price') then raise exception 'Invalid recommendation capability';end if;
 if (select count(distinct x->'data'->>'entityId') from jsonb_array_elements(p_changes) x where x->>'kind'='proposals')<>size or (select count(*) from jsonb_array_elements(p_changes) x where x->>'kind'='proposals')<>size then raise exception 'Invalid recommendation coverage';end if;
 intent:=jsonb_build_object('job',j.id,'checkpoint',j.processed,'action',jsonb_build_object('type','run','module','repricer','productIds',ids),'generation',p_generation,'configVersion',j.config_version,'listingVersions',p_versions);
 receipt:=sellerpiece_r335_20261027.automation_v3_decision_commit(j.tenant_id,j.actor_id,p_event,intent,p_generation,j.config_version,p_versions,p_changes,null);
 if j.lease_until<=clock_timestamp() then raise exception 'Worker lease fenced';end if;
 -- Decisions/receipt and progress commit or roll back together.
 update sellerpiece_r335_20261027.recommendation_jobs set recommended=recommended+(select count(*) from jsonb_array_elements(p_changes) x where x->>'kind'='proposals' and x->'data'->>'status'='Recommended'),held=held+(select count(*) from jsonb_array_elements(p_changes) x where x->>'kind'='proposals' and x->'data'->>'status'='Rejected'),processed=processed+size,state=case when processed+size=jsonb_array_length(selection) then 'completed' else 'queued' end,checkpoint_events=array_append(checkpoint_events,p_event),last_event=p_event,last_owner=p_owner,last_checkpoint_hash=encode(sha256(convert_to(jsonb_build_array(p_generation,p_versions,p_changes)::text,'UTF8')),'hex'),batch_event=gen_random_uuid(),owner=null,lease_until=null,next_attempt=clock_timestamp(),updated_at=clock_timestamp() where tenant_id=p_tenant and id=p_id returning * into j;
 insert into sellerpiece_r335_20261027.audit_logs(tenant_id,actor_id,action,entity) values(j.tenant_id,j.actor_id,'recommendation_job_checkpoint',j.id::text);
 return sellerpiece_r335_20261027_private.recommendation_job_view(j);
end $$;
create function sellerpiece_r335_20261027_private.recommendation_job_fail(p_tenant uuid,p_id uuid,p_owner uuid,p_fence bigint,p_failure text) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare j sellerpiece_r335_20261027.recommendation_jobs;policy sellerpiece_r335_20261027.recommendation_job_policy;retry boolean;
begin
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 select * into j from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant and id=p_id for update;
 if not found or j.state<>'processing' or j.owner is distinct from p_owner or j.fence is distinct from p_fence or j.lease_until<=clock_timestamp() then raise exception 'Worker lease fenced';end if;
 if p_failure is null or p_failure not in ('transient','contention','interrupted','invalid_inputs','unauthorized','stopped') then raise exception 'Invalid failure classification';end if;
 select * into strict policy from sellerpiece_r335_20261027.recommendation_job_policy;
 retry:=p_failure in ('transient','contention','interrupted') and j.failures+1<policy.max_failures;
 update sellerpiece_r335_20261027.recommendation_jobs set state=case when retry then 'retry_wait' else 'failed' end,failures=failures+1,last_failure=case when not retry and p_failure in ('transient','contention','interrupted') then 'retry_exhausted' else p_failure end,owner=null,lease_until=null,fence=fence+1,next_attempt=clock_timestamp()+make_interval(secs=>least(300,policy.backoff_seconds*power(2,least(j.failures,8)))::int),updated_at=clock_timestamp() where tenant_id=p_tenant and id=p_id returning * into j;
 return sellerpiece_r335_20261027_private.recommendation_job_view(j);
end $$;
revoke all on function sellerpiece_r335_20261027_private.recommendation_job_owned(uuid,uuid,uuid,bigint),sellerpiece_r335_20261027_private.recommendation_job_claim(uuid),sellerpiece_r335_20261027_private.recommendation_job_context(uuid,uuid,uuid,bigint),sellerpiece_r335_20261027_private.recommendation_job_heartbeat(uuid,uuid,uuid,bigint),sellerpiece_r335_20261027_private.recommendation_job_checkpoint(uuid,uuid,uuid,bigint,uuid,bigint,jsonb,jsonb),sellerpiece_r335_20261027_private.recommendation_job_fail(uuid,uuid,uuid,bigint,text) from public,anon,authenticated,service_role;
grant usage on schema sellerpiece_r335_20261027_private to sellerpiece_recommendation_worker;
grant execute on function sellerpiece_r335_20261027_private.recommendation_job_claim(uuid),sellerpiece_r335_20261027_private.recommendation_job_context(uuid,uuid,uuid,bigint),sellerpiece_r335_20261027_private.recommendation_job_heartbeat(uuid,uuid,uuid,bigint),sellerpiece_r335_20261027_private.recommendation_job_checkpoint(uuid,uuid,uuid,bigint,uuid,bigint,jsonb,jsonb),sellerpiece_r335_20261027_private.recommendation_job_fail(uuid,uuid,uuid,bigint,text) to sellerpiece_recommendation_worker;

create function sellerpiece_r335_20261027.recommendation_job_retry(p_tenant uuid,p_actor uuid,p_id uuid,p_key uuid) returns jsonb language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare j sellerpiece_r335_20261027.recommendation_jobs;child sellerpiece_r335_20261027.recommendation_jobs;ids text[];result jsonb;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 select * into j from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant and id=p_id for update;
 if not found or j.state<>'failed' then raise exception 'Failed job unavailable';end if;
 select * into child from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant and retry_of=p_id;
 if found then
 if child.idempotency_key is distinct from p_key or child.actor_id<>p_actor then raise exception 'Retry intent changed';end if;
 return sellerpiece_r335_20261027_private.recommendation_job_view(child);end if;
 if exists(select 1 from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant and idempotency_key=p_key) then raise exception 'Retry intent changed';end if;
 select array_agg(x->>'productId' order by ordinal) into ids from jsonb_array_elements(j.selection) with ordinality a(x,ordinal) where ordinal>j.processed;
 if ids is null then raise exception 'No unfinished job selection';end if;
 result:=sellerpiece_r335_20261027.recommendation_job_submit(p_tenant,p_actor,p_key,ids,'independent_batches');
 update sellerpiece_r335_20261027.recommendation_jobs set retry_of=p_id,logical_id=coalesce(j.logical_id,j.id) where tenant_id=p_tenant and id=(result->>'id')::uuid returning * into child;
 return sellerpiece_r335_20261027_private.recommendation_job_view(child);
end $$;
create function sellerpiece_r335_20261027.recommendation_job_prune(p_tenant uuid,p_actor uuid) returns integer language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare n integer;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 delete from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant and id in(select id from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant and state in ('completed','cancelled','failed') and updated_at<clock_timestamp()-interval '30 days' order by updated_at limit 100);
 get diagnostics n=row_count;return n;
end $$;
revoke all on function sellerpiece_r335_20261027.recommendation_job_retry(uuid,uuid,uuid,uuid),sellerpiece_r335_20261027.recommendation_job_prune(uuid,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.recommendation_job_retry(uuid,uuid,uuid,uuid),sellerpiece_r335_20261027.recommendation_job_prune(uuid,uuid) to service_role;

create function sellerpiece_r335_20261027_private.recommendation_job_guard() returns trigger language plpgsql security invoker set search_path='' set timezone='UTC' as $$
begin
 if tg_op='DELETE' then
 if pg_trigger_depth()>1 then return old;end if;
 if old.state not in ('completed','failed','cancelled') or old.updated_at>=clock_timestamp()-interval '30 days' then raise exception 'Job retention fence';end if;
 return old;end if;
 if (new.tenant_id,new.id,new.idempotency_key,new.actor_id,new.selection,new.binding,new.config_version,new.semantics) is distinct from (old.tenant_id,old.id,old.idempotency_key,old.actor_id,old.selection,old.binding,old.config_version,old.semantics) then raise exception 'Immutable job identity';end if;
 if new.fence<old.fence or new.processed<old.processed or new.attempts<old.attempts or new.failures<old.failures then raise exception 'Invalid job progress transition';end if;
 if new.state<>old.state and not ((old.state='queued' and new.state in ('processing','cancelled')) or (old.state='retry_wait' and new.state in ('processing','cancelled','failed')) or (old.state='processing' and new.state in ('queued','retry_wait','completed','failed','cancelled'))) then raise exception 'Invalid job state transition';end if;
 return new;
end $$;
create trigger recommendation_job_guard before update or delete on sellerpiece_r335_20261027.recommendation_jobs for each row execute function sellerpiece_r335_20261027_private.recommendation_job_guard();
revoke all on function sellerpiece_r335_20261027_private.recommendation_job_guard() from public,anon,authenticated;

create function sellerpiece_r335_20261027.recommendation_job_results(p_tenant uuid,p_actor uuid,p_id uuid,p_checkpoint integer default 0) returns jsonb language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare j sellerpiece_r335_20261027.recommendation_jobs;receipt jsonb;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,false);
 select * into j from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant and id=p_id;
 if not found then raise exception 'Job unavailable';end if;
 if p_checkpoint is null or p_checkpoint<0 or p_checkpoint>=cardinality(j.checkpoint_events) then raise exception 'Checkpoint unavailable';end if;
 select response into strict receipt from sellerpiece_r335_20261027.automation_v3_receipts where tenant_id=p_tenant and id=j.checkpoint_events[p_checkpoint+1];
 return jsonb_build_object('id',j.id,'checkpoint',p_checkpoint,'totalCheckpoints',cardinality(j.checkpoint_events),'receipt',receipt);
end $$;
revoke all on function sellerpiece_r335_20261027.recommendation_job_results(uuid,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.recommendation_job_results(uuid,uuid,uuid,integer) to service_role;
commit;

-- Source 20261027083913_automation_r33_retry_policy_guard.sql
begin;
-- A reduced retry ceiling must terminate exhausted queued work without stalling claims.
create or replace function sellerpiece_r335_20261027_private.recommendation_job_guard() returns trigger language plpgsql security invoker set search_path='' set timezone='UTC' as $$
begin
 if tg_op='DELETE' then
 if pg_trigger_depth()>1 then return old;end if;
 if old.state not in ('completed','failed','cancelled') or old.updated_at>=clock_timestamp()-interval '30 days' then raise exception 'Job retention fence';end if;
 return old;end if;
 if (new.tenant_id,new.id,new.idempotency_key,new.actor_id,new.selection,new.binding,new.config_version,new.semantics) is distinct from (old.tenant_id,old.id,old.idempotency_key,old.actor_id,old.selection,old.binding,old.config_version,old.semantics) then raise exception 'Immutable job identity';end if;
 if new.fence<old.fence or new.processed<old.processed or new.attempts<old.attempts or new.failures<old.failures then raise exception 'Invalid job progress transition';end if;
 if new.state<>old.state and not ((old.state='queued' and (new.state in ('processing','cancelled') or (new.state='failed' and new.last_failure='retry_exhausted' and new.failures>=(select max_failures from sellerpiece_r335_20261027.recommendation_job_policy)))) or (old.state='retry_wait' and new.state in ('processing','cancelled','failed')) or (old.state='processing' and new.state in ('queued','retry_wait','completed','failed','cancelled'))) then raise exception 'Invalid job state transition';end if;
 return new;
end $$;
commit;

-- Source 20261027085251_automation_r33_retained_job_receipts.sql
begin;
-- Retain identity/result references when bounded operational metadata expires.
-- Distinct hash prefixes cannot match generic automation action replay hashes.
alter table sellerpiece_r335_20261027.recommendation_job_policy add column max_archive integer not null default 10000 check(max_archive between 20 and 10000);
alter function sellerpiece_r335_20261027.recommendation_job_submit(uuid,uuid,uuid,text[],text) rename to recommendation_job_submit_current;
alter function sellerpiece_r335_20261027.recommendation_job_submit_current(uuid,uuid,uuid,text[],text) set schema sellerpiece_r335_20261027_private;
alter function sellerpiece_r335_20261027.recommendation_job_status(uuid,uuid,uuid) rename to recommendation_job_status_current;
alter function sellerpiece_r335_20261027.recommendation_job_status_current(uuid,uuid,uuid) set schema sellerpiece_r335_20261027_private;
alter function sellerpiece_r335_20261027.recommendation_job_results(uuid,uuid,uuid,integer) rename to recommendation_job_results_current;
alter function sellerpiece_r335_20261027.recommendation_job_results_current(uuid,uuid,uuid,integer) set schema sellerpiece_r335_20261027_private;
create function sellerpiece_r335_20261027_private.recommendation_job_digest(p_actor uuid,p_products text[]) returns text language sql immutable security invoker set search_path='' as $$
 select encode(sha256(convert_to(jsonb_build_object('actor',p_actor,'semantics','independent_batches','products',(select jsonb_agg(x order by x) from unnest(p_products) x))::text,'UTF8')),'hex')
$$;
create function sellerpiece_r335_20261027_private.recommendation_job_retained(p_tenant uuid,p_actor uuid,p_id uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare receipt jsonb;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,false);
 select response into receipt from sellerpiece_r335_20261027.automation_v3_receipts where tenant_id=p_tenant and id=p_id and response->>'kind'='r33_terminal' and intent_hash like 'r33:terminal:%';
 if not found then raise exception 'Job unavailable';end if;
 return receipt;
end $$;
create function sellerpiece_r335_20261027.recommendation_job_status(p_tenant uuid,p_actor uuid,p_id uuid default null) returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,false);
 if p_id is null or exists(select 1 from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant and id=p_id) then return sellerpiece_r335_20261027_private.recommendation_job_status_current(p_tenant,p_actor,p_id);end if;
 return sellerpiece_r335_20261027_private.recommendation_job_retained(p_tenant,p_actor,p_id)->'progress';
end $$;
create function sellerpiece_r335_20261027.recommendation_job_submit(p_tenant uuid,p_actor uuid,p_key uuid,p_products text[],p_semantics text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare registration sellerpiece_r335_20261027.automation_v3_receipts;receipt jsonb;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 if p_semantics is distinct from 'independent_batches' then raise exception 'Invalid job semantics';end if;
 -- Existing operational rows keep their strict original actor/selection checks.
 if exists(select 1 from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant and idempotency_key=p_key) then return sellerpiece_r335_20261027_private.recommendation_job_submit_current(p_tenant,p_actor,p_key,p_products,p_semantics);end if;
 select * into registration from sellerpiece_r335_20261027.automation_v3_receipts where tenant_id=p_tenant and id=p_key;
 if found then
 if registration.response->>'kind' is distinct from 'r33_submission' or registration.intent_hash is distinct from 'r33:submission:'||sellerpiece_r335_20261027_private.recommendation_job_digest(p_actor,p_products) then raise exception 'Job idempotency intent changed';end if;
 receipt:=sellerpiece_r335_20261027_private.recommendation_job_retained(p_tenant,p_actor,(registration.response->>'jobId')::uuid);
 return receipt->'progress';end if;
 return sellerpiece_r335_20261027_private.recommendation_job_submit_current(p_tenant,p_actor,p_key,p_products,p_semantics);
end $$;
create function sellerpiece_r335_20261027.recommendation_job_results(p_tenant uuid,p_actor uuid,p_id uuid,p_checkpoint integer default 0) returns jsonb language plpgsql security invoker set search_path='' as $$
declare archived jsonb;events jsonb;receipt jsonb;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,false);
 if exists(select 1 from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant and id=p_id) then return sellerpiece_r335_20261027_private.recommendation_job_results_current(p_tenant,p_actor,p_id,p_checkpoint);end if;
 archived:=sellerpiece_r335_20261027_private.recommendation_job_retained(p_tenant,p_actor,p_id);events:=archived->'checkpoints';
 if p_checkpoint is null or p_checkpoint<0 or p_checkpoint>=jsonb_array_length(events) then raise exception 'Checkpoint unavailable';end if;
 select response into strict receipt from sellerpiece_r335_20261027.automation_v3_receipts where tenant_id=p_tenant and id=(events->>p_checkpoint)::uuid;
 return jsonb_build_object('id',p_id,'checkpoint',p_checkpoint,'totalCheckpoints',jsonb_array_length(events),'receipt',receipt);
end $$;
create or replace function sellerpiece_r335_20261027.recommendation_job_prune(p_tenant uuid,p_actor uuid) returns integer language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare j sellerpiece_r335_20261027.recommendation_jobs;ids text[];digest text;summary jsonb;registration jsonb;n integer:=0;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 for j in select * from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant and state in ('completed','cancelled','failed') and updated_at<clock_timestamp()-interval '30 days' order by updated_at,id limit 100 for update loop
 if (select count(*) from sellerpiece_r335_20261027.automation_v3_receipts where tenant_id=p_tenant and intent_hash like 'r33:submission:%')>=(select max_archive from sellerpiece_r335_20261027.recommendation_job_policy) then raise exception 'Job archive capacity exceeded';end if;
 select array_agg(x->>'productId' order by x->>'productId') into ids from jsonb_array_elements(j.selection) x;
 digest:=sellerpiece_r335_20261027_private.recommendation_job_digest(j.actor_id,ids);
 registration:=jsonb_build_object('kind','r33_submission','jobId',j.id);
 summary:=jsonb_build_object('kind','r33_terminal','progress',sellerpiece_r335_20261027_private.recommendation_job_view(j),'checkpoints',to_jsonb(j.checkpoint_events));
 -- Incompatible pre-existing event identities abort the whole bounded prune.
 if exists(select 1 from sellerpiece_r335_20261027.automation_v3_receipts where tenant_id=p_tenant and id in (j.idempotency_key,j.id)) or j.id=j.idempotency_key then raise exception 'Job receipt identity unavailable';end if;
 insert into sellerpiece_r335_20261027.automation_v3_receipts(tenant_id,id,intent_hash,response) values(p_tenant,j.idempotency_key,'r33:submission:'||digest,registration),(p_tenant,j.id,'r33:terminal:'||digest,summary);
 delete from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant and id=j.id;
 n:=n+1;
 end loop;return n;
end $$;
revoke all on function sellerpiece_r335_20261027_private.recommendation_job_digest(uuid,text[]),sellerpiece_r335_20261027_private.recommendation_job_retained(uuid,uuid,uuid),sellerpiece_r335_20261027.recommendation_job_submit(uuid,uuid,uuid,text[],text),sellerpiece_r335_20261027.recommendation_job_status(uuid,uuid,uuid),sellerpiece_r335_20261027.recommendation_job_results(uuid,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027_private.recommendation_job_digest(uuid,text[]),sellerpiece_r335_20261027_private.recommendation_job_retained(uuid,uuid,uuid),sellerpiece_r335_20261027.recommendation_job_submit(uuid,uuid,uuid,text[],text),sellerpiece_r335_20261027.recommendation_job_status(uuid,uuid,uuid),sellerpiece_r335_20261027.recommendation_job_results(uuid,uuid,uuid,integer) to service_role;
commit;

-- Source 20261027135757_automation_r335_operations.sql
begin;
-- Aggregate operational timing only; no financial or authentication data.
alter table sellerpiece_r335_20261027.recommendation_jobs add column first_claimed_at timestamptz,
 add column finished_at timestamptz,
 add column processing_ms bigint not null default 0 check(processing_ms>=0);
create function sellerpiece_r335_20261027_private.recommendation_job_timing() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 new.first_claimed_at:=old.first_claimed_at;
 new.finished_at:=old.finished_at;
 new.processing_ms:=old.processing_ms;
 if new.state='processing' and new.first_claimed_at is null then new.first_claimed_at:=clock_timestamp();end if;
 if old.state='processing' and (new.state<>'processing' or new.fence<>old.fence) then
  new.processing_ms:=old.processing_ms+greatest(0,extract(epoch from (least(clock_timestamp(),old.lease_until)-old.last_claimed))*1000)::bigint;
 end if;
 if new.state in ('completed','failed','cancelled') and old.state not in ('completed','failed','cancelled') then new.finished_at:=clock_timestamp();end if;
 return new;
end $$;
create trigger recommendation_job_timing before update on sellerpiece_r335_20261027.recommendation_jobs for each row execute function sellerpiece_r335_20261027_private.recommendation_job_timing();
revoke all on function sellerpiece_r335_20261027_private.recommendation_job_timing() from public,anon,authenticated;
create index recommendation_job_registration_count on sellerpiece_r335_20261027.automation_v3_receipts(tenant_id) where intent_hash like 'r33:submission:%';
create function sellerpiece_r335_20261027.recommendation_job_operations(p_tenant uuid,p_actor uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;policy sellerpiece_r335_20261027.recommendation_job_policy;at_time timestamptz:=clock_timestamp();archived bigint;
begin
 perform sellerpiece_r335_20261027_private.automation_v3_authorize(p_tenant,p_actor,false);
 select * into strict policy from sellerpiece_r335_20261027.recommendation_job_policy;
 select count(*) into archived from sellerpiece_r335_20261027.automation_v3_receipts where tenant_id=p_tenant and intent_hash like 'r33:submission:%';
 select jsonb_build_object(
 'queued',count(*) filter(where state='queued'),
 'processing',count(*) filter(where state='processing'),
 'retryWait',count(*) filter(where state='retry_wait'),
 'failed',count(*) filter(where state='failed'),
 'cancelled',count(*) filter(where state='cancelled'),
 'completed',count(*) filter(where state='completed'),
 'eligible',count(*) filter(where state in ('queued','retry_wait') and next_attempt<=at_time),
 'activeLeases',count(*) filter(where state='processing' and lease_until>at_time),
 'expiredLeases',count(*) filter(where state='processing' and lease_until<=at_time),
 'oldestEligibleAgeMs',coalesce(max(greatest(0,extract(epoch from (at_time-created_at))*1000)) filter(where state in ('queued','retry_wait') and next_attempt<=at_time),0),
 'queueWaitMaxMs',coalesce(max(greatest(0,extract(epoch from (coalesce(first_claimed_at,finished_at,at_time)-created_at))*1000)),0),
 'processingMs',coalesce(sum(processing_ms),0),
 'totalAttempts',coalesce(sum(attempts),0),'totalFailures',coalesce(sum(failures),0),
 'exhausted',count(*) filter(where state='failed' and last_failure='retry_exhausted'),
 'nextRetryInMs',coalesce(min(greatest(0,extract(epoch from (next_attempt-at_time))*1000)) filter(where state='retry_wait'),0),
 'hotRows',count(*),'archivedRegistrations',archived,
 'queueCapacityReached',count(*) filter(where state in ('queued','processing','retry_wait'))>=policy.max_queued,
 'historyCapacityReached',count(*)>=policy.max_history,'archiveCapacityReached',archived>=policy.max_archive,
 'failureCategories',jsonb_build_object(
 'transient',count(*) filter(where last_failure='transient'),'contention',count(*) filter(where last_failure='contention'),
 'interrupted',count(*) filter(where last_failure='interrupted'),'invalid_inputs',count(*) filter(where last_failure='invalid_inputs'),
 'unauthorized',count(*) filter(where last_failure='unauthorized'),'stopped',count(*) filter(where last_failure='stopped'),
 'retry_exhausted',count(*) filter(where last_failure='retry_exhausted')))
 into result from sellerpiece_r335_20261027.recommendation_jobs where tenant_id=p_tenant;
 return result;
end $$;
revoke all on function sellerpiece_r335_20261027.recommendation_job_operations(uuid,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r335_20261027.recommendation_job_operations(uuid,uuid) to service_role;
commit;
