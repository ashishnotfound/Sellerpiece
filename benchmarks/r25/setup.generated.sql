begin;
create schema sellerpiece_r25_v2;
revoke all on schema sellerpiece_r25_v2 from public,anon,authenticated;
grant usage on schema sellerpiece_r25_v2 to authenticated,service_role;
create table sellerpiece_r25_v2.users(id uuid primary key);
alter table sellerpiece_r25_v2.users enable row level security;
revoke all on sellerpiece_r25_v2.users from public,anon,authenticated;
commit;
begin;
create schema if not exists sellerpiece_r25_v2_private;
revoke all on schema sellerpiece_r25_v2_private from public, anon, authenticated;
grant usage on schema sellerpiece_r25_v2_private to service_role;

create table sellerpiece_r25_v2.tenants (
 id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 1 and 100), created_at timestamptz not null default now()
);
create table sellerpiece_r25_v2.memberships (
 tenant_id uuid not null references sellerpiece_r25_v2.tenants(id) on delete cascade,
 user_id uuid not null references sellerpiece_r25_v2.users(id) on delete cascade,
 role text not null check(role in ('owner','admin','viewer')),
 primary key(tenant_id,user_id)
);
create index memberships_by_user on sellerpiece_r25_v2.memberships(user_id,tenant_id);
alter table sellerpiece_r25_v2.tenants enable row level security;
alter table sellerpiece_r25_v2.memberships enable row level security;
create policy own_memberships on sellerpiece_r25_v2.memberships for select to authenticated using(user_id=(select auth.uid()));
create policy member_tenants on sellerpiece_r25_v2.tenants for select to authenticated using(exists(select 1 from sellerpiece_r25_v2.memberships m where m.tenant_id=id and m.user_id=(select auth.uid())));
grant select on sellerpiece_r25_v2.tenants,sellerpiece_r25_v2.memberships to authenticated;
grant all on sellerpiece_r25_v2.tenants,sellerpiece_r25_v2.memberships to service_role;

create table sellerpiece_r25_v2.products (
 tenant_id uuid not null references sellerpiece_r25_v2.tenants(id) on delete cascade,
 id text not null, marketplace text not null, currency text not null check(currency in ('INR','USD')),
 data jsonb not null, updated_at timestamptz not null default now(), primary key(tenant_id,id)
);
create table sellerpiece_r25_v2.orders (
 tenant_id uuid not null references sellerpiece_r25_v2.tenants(id) on delete cascade,
 id text not null, marketplace text not null, currency text not null check(currency in ('INR','USD')),
 order_date date not null, data jsonb not null, updated_at timestamptz not null default now(), primary key(tenant_id,marketplace,id)
);
create index orders_by_period on sellerpiece_r25_v2.orders(tenant_id,order_date);
create table sellerpiece_r25_v2.financial_events (
 tenant_id uuid not null references sellerpiece_r25_v2.tenants(id) on delete cascade,
 id text not null, marketplace text not null, currency text not null check(currency in ('INR','USD')),
 source text not null, component_key text not null,
 kind text not null check(kind in ('sale','discount','refund','fees','cogs','advertising','shipping','tax','expense','reimbursement')),
 amount bigint not null check(amount between -9007199254740991 and 9007199254740991), event_date date not null,
 status text not null check(status in ('estimated','actual')), data jsonb not null,
 primary key(tenant_id,marketplace,source,id), created_at timestamptz not null default now()
);
create index events_by_period on sellerpiece_r25_v2.financial_events(tenant_id,currency,event_date);
create index events_by_component on sellerpiece_r25_v2.financial_events(tenant_id,marketplace,component_key,status);
create table sellerpiece_r25_v2.expenses (tenant_id uuid not null references sellerpiece_r25_v2.tenants(id) on delete cascade,id text not null,data jsonb not null,primary key(tenant_id,id));
create table sellerpiece_r25_v2.campaigns (tenant_id uuid not null references sellerpiece_r25_v2.tenants(id) on delete cascade,id text not null,data jsonb not null,primary key(tenant_id,id));
create table sellerpiece_r25_v2.purchase_orders (tenant_id uuid not null references sellerpiece_r25_v2.tenants(id) on delete cascade,id text not null,data jsonb not null,primary key(tenant_id,id));
create table sellerpiece_r25_v2.preferences (tenant_id uuid primary key references sellerpiece_r25_v2.tenants(id) on delete cascade,data jsonb not null default '{}');
create table sellerpiece_r25_v2.dismissed_alerts (tenant_id uuid not null references sellerpiece_r25_v2.tenants(id) on delete cascade,id text not null,primary key(tenant_id,id));
create table sellerpiece_r25_v2.cost_history (tenant_id uuid not null references sellerpiece_r25_v2.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),product_id text not null,effective_date date not null,unit_cost bigint not null check(unit_cost>=0),currency text not null,unique(tenant_id,product_id,effective_date),foreign key(tenant_id,product_id) references sellerpiece_r25_v2.products(tenant_id,id));
create table sellerpiece_r25_v2.inventory_snapshots (tenant_id uuid not null references sellerpiece_r25_v2.tenants(id) on delete cascade,id text not null,observed_at timestamptz not null,data jsonb not null,primary key(tenant_id,id));
create table sellerpiece_r25_v2.sync_jobs (tenant_id uuid not null references sellerpiece_r25_v2.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),provider text not null,status text not null check(status in ('queued','running','succeeded','failed')),started_at timestamptz,finished_at timestamptz,checkpoint jsonb,error_code text,created_at timestamptz not null default now());
create index sync_jobs_by_tenant on sellerpiece_r25_v2.sync_jobs(tenant_id,created_at desc);
create unique index one_running_job on sellerpiece_r25_v2.sync_jobs(tenant_id,provider) where status in ('queued','running');
create table sellerpiece_r25_v2.raw_imports (tenant_id uuid not null references sellerpiece_r25_v2.tenants(id) on delete cascade,provider text not null,id text not null,imported_at timestamptz not null default now(),data jsonb not null,primary key(tenant_id,provider,id));
create table sellerpiece_r25_v2.reconciliations (tenant_id uuid not null references sellerpiece_r25_v2.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),currency text not null,period_start date not null,period_end date not null,expected_amount bigint not null,observed_amount bigint not null,status text not null check(status in ('unmatched','matched','review')),created_at timestamptz not null default now());
create table sellerpiece_r25_v2.audit_logs (tenant_id uuid not null references sellerpiece_r25_v2.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),actor_id uuid references sellerpiece_r25_v2.users(id),action text not null,entity text not null,created_at timestamptz not null default now());

do $$ declare table_name text; writable boolean; begin
 foreach table_name in array array['products','orders','financial_events','expenses','campaigns','purchase_orders','preferences','dismissed_alerts','cost_history','inventory_snapshots','sync_jobs','raw_imports','reconciliations','audit_logs'] loop
  execute format('alter table sellerpiece_r25_v2.%I enable row level security',table_name);
  execute format('create policy tenant_read on sellerpiece_r25_v2.%I for select to authenticated using(exists(select 1 from sellerpiece_r25_v2.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',table_name,table_name);
  execute format('grant select on sellerpiece_r25_v2.%I to authenticated',table_name);
  writable:=table_name=any(array['products','expenses','purchase_orders','preferences','dismissed_alerts']);
  if writable then
   execute format('create policy tenant_insert on sellerpiece_r25_v2.%I for insert to authenticated with check(exists(select 1 from sellerpiece_r25_v2.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin'')))',table_name,table_name);
   execute format('create policy tenant_update on sellerpiece_r25_v2.%I for update to authenticated using(exists(select 1 from sellerpiece_r25_v2.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin''))) with check(exists(select 1 from sellerpiece_r25_v2.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin'')))',table_name,table_name,table_name);
   execute format('create policy tenant_delete on sellerpiece_r25_v2.%I for delete to authenticated using(exists(select 1 from sellerpiece_r25_v2.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin'')))',table_name,table_name);
   execute format('grant insert,update,delete on sellerpiece_r25_v2.%I to authenticated',table_name);
  end if;
  execute format('grant all on sellerpiece_r25_v2.%I to service_role',table_name);
 end loop;
end $$;

create table sellerpiece_r25_v2_private.credentials (tenant_id uuid not null references sellerpiece_r25_v2.tenants(id) on delete cascade,provider text not null check(provider in ('sp','ads')),encrypted_token text not null,seller_id text,region text not null,marketplace text not null,updated_at timestamptz not null default now(),primary key(tenant_id,provider));
create table sellerpiece_r25_v2_private.oauth_states (state_hash text primary key,tenant_id uuid not null references sellerpiece_r25_v2.tenants(id) on delete cascade,user_id uuid not null references sellerpiece_r25_v2.users(id),provider text not null,expires_at timestamptz not null,region text not null,marketplace text not null);
alter table sellerpiece_r25_v2_private.credentials enable row level security;
alter table sellerpiece_r25_v2_private.oauth_states enable row level security;
grant all on sellerpiece_r25_v2_private.credentials,sellerpiece_r25_v2_private.oauth_states to service_role;

-- RPC functions are invoker-scoped and executable only by the server service role.
create function sellerpiece_r25_v2.store_oauth_state(p_hash text,p_tenant uuid,p_user uuid,p_provider text,p_region text,p_marketplace text) returns void language sql security invoker set search_path='' as $$insert into sellerpiece_r25_v2_private.oauth_states values(p_hash,p_tenant,p_user,p_provider,now()+interval '10 minutes',p_region,p_marketplace)$$;
create function sellerpiece_r25_v2.consume_oauth_state(p_hash text) returns setof sellerpiece_r25_v2_private.oauth_states language sql security invoker set search_path='' as $$delete from sellerpiece_r25_v2_private.oauth_states where state_hash=p_hash and expires_at>now() returning *$$;
create function sellerpiece_r25_v2.store_credential(p_tenant uuid,p_provider text,p_token text,p_seller text,p_region text,p_marketplace text) returns void language sql security invoker set search_path='' as $$insert into sellerpiece_r25_v2_private.credentials values(p_tenant,p_provider,p_token,p_seller,p_region,p_marketplace,now()) on conflict(tenant_id,provider) do update set encrypted_token=excluded.encrypted_token,seller_id=excluded.seller_id,region=excluded.region,marketplace=excluded.marketplace,updated_at=now()$$;
create function sellerpiece_r25_v2.read_credential(p_tenant uuid,p_provider text) returns setof sellerpiece_r25_v2_private.credentials language sql security invoker set search_path='' as $$select * from sellerpiece_r25_v2_private.credentials where tenant_id=p_tenant and provider=p_provider$$;
revoke execute on function sellerpiece_r25_v2.store_oauth_state(text,uuid,uuid,text,text,text),sellerpiece_r25_v2.consume_oauth_state(text),sellerpiece_r25_v2.store_credential(uuid,text,text,text,text,text),sellerpiece_r25_v2.read_credential(uuid,text) from public,anon,authenticated;
grant execute on function sellerpiece_r25_v2.store_oauth_state(text,uuid,uuid,text,text,text),sellerpiece_r25_v2.consume_oauth_state(text),sellerpiece_r25_v2.store_credential(uuid,text,text,text,text,text),sellerpiece_r25_v2.read_credential(uuid,text) to service_role;

-- Inventory receipt is an atomic row-locked transaction, subject to caller RLS.
create function sellerpiece_r25_v2.transition_purchase_order(p_tenant uuid,p_id text,p_status text) returns void language plpgsql security invoker set search_path='' as $$
declare po jsonb; product jsonb; current_status text; quantity int;
begin
 if p_status not in ('Ordered','Received') then raise exception 'Invalid status'; end if;
 select data into po from sellerpiece_r25_v2.purchase_orders where tenant_id=p_tenant and id=p_id for update;
 if po is null then raise exception 'Purchase order unavailable'; end if;
 current_status:=po->>'status';quantity:=(po->>'quantity')::int;
 if current_status=p_status then return; end if;
 if current_status='Received' then raise exception 'Receipt is final'; end if;
 select data into product from sellerpiece_r25_v2.products where tenant_id=p_tenant and id=po->>'productId' for update;
 if product is null then raise exception 'Product unavailable'; end if;
 if p_status='Ordered' then product:=jsonb_set(product,'{inbound}',to_jsonb(coalesce((product->>'inbound')::int,0)+quantity));
 else
  product:=jsonb_set(product,'{stock}',to_jsonb(coalesce((product->>'stock')::int,0)+quantity));
  if current_status='Ordered' then product:=jsonb_set(product,'{inbound}',to_jsonb(greatest(0,coalesce((product->>'inbound')::int,0)-quantity)));end if;
 end if;
 update sellerpiece_r25_v2.products set data=product,updated_at=now() where tenant_id=p_tenant and id=po->>'productId';
 update sellerpiece_r25_v2.purchase_orders set data=jsonb_set(po,'{status}',to_jsonb(p_status)) where tenant_id=p_tenant and id=p_id;
end $$;
revoke execute on function sellerpiece_r25_v2.transition_purchase_order(uuid,text,text) from public,anon;
grant execute on function sellerpiece_r25_v2.transition_purchase_order(uuid,text,text) to authenticated,service_role;
create function sellerpiece_r25_v2.store_product_configuration(p_tenant uuid,p_id text,p_patch jsonb,p_effective date,p_actor uuid) returns void language plpgsql security invoker set search_path='' as $$
declare product_currency text;
begin
 update sellerpiece_r25_v2.products set data=data||p_patch,updated_at=now() where tenant_id=p_tenant and id=p_id returning currency into product_currency;
 if not found then raise exception 'Product unavailable';end if;
 if p_patch ? 'cost' then
  insert into sellerpiece_r25_v2.cost_history(tenant_id,product_id,effective_date,unit_cost,currency) values(p_tenant,p_id,p_effective,(p_patch->>'cost')::bigint,product_currency)
  on conflict(tenant_id,product_id,effective_date) do update set unit_cost=excluded.unit_cost;
 end if;
 insert into sellerpiece_r25_v2.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'product_updated',p_id);
end $$;
revoke execute on function sellerpiece_r25_v2.store_product_configuration(uuid,text,jsonb,date,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r25_v2.store_product_configuration(uuid,text,jsonb,date,uuid) to service_role;
commit;

begin;
create table sellerpiece_r25_v2.automation_state(tenant_id uuid primary key references sellerpiece_r25_v2.tenants(id) on delete cascade,revision bigint not null default 0,data jsonb not null,updated_at timestamptz not null default now());
alter table sellerpiece_r25_v2.automation_state enable row level security;
create policy tenant_read on sellerpiece_r25_v2.automation_state for select to authenticated using(exists(select 1 from sellerpiece_r25_v2.memberships m where m.tenant_id=automation_state.tenant_id and m.user_id=(select auth.uid())));
grant select on sellerpiece_r25_v2.automation_state to authenticated; grant all on sellerpiece_r25_v2.automation_state to service_role;
do $$ declare t text; begin
 foreach t in array array['repricing_rules','repricing_assignments','competitor_observations','repricing_events','price_history','advertising_accounts','managed_campaigns','ad_groups','ad_keywords','ad_targets','search_term_performance','ppc_automation_rules','automation_execution_logs','seller_approvals'] loop
  execute format('create table sellerpiece_r25_v2.%I(tenant_id uuid not null references sellerpiece_r25_v2.tenants(id) on delete cascade,id text not null,data jsonb not null,created_at timestamptz not null default now(),primary key(tenant_id,id))',t);
  execute format('alter table sellerpiece_r25_v2.%I enable row level security',t);
  execute format('create policy tenant_read on sellerpiece_r25_v2.%I for select to authenticated using(exists(select 1 from sellerpiece_r25_v2.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',t,t);
  execute format('grant select on sellerpiece_r25_v2.%I to authenticated',t); execute format('grant all on sellerpiece_r25_v2.%I to service_role',t);
 end loop;
end $$;
create index repricing_events_by_time on sellerpiece_r25_v2.repricing_events(tenant_id,created_at desc);
create index automation_logs_by_time on sellerpiece_r25_v2.automation_execution_logs(tenant_id,created_at desc);
create function sellerpiece_r25_v2.save_automation_state(p_tenant uuid,p_expected bigint,p_state jsonb,p_actor uuid) returns void language plpgsql security invoker set search_path='' as $$
declare actual bigint; t text; key_name text; record jsonb; record_id text; append_only boolean;
begin
 if not exists(select 1 from sellerpiece_r25_v2.memberships where tenant_id=p_tenant and user_id=p_actor and role in ('owner','admin')) then raise exception 'Writer access required'; end if;
 insert into sellerpiece_r25_v2.automation_state(tenant_id,revision,data) values(p_tenant,0,'{}') on conflict do nothing;
 select revision into actual from sellerpiece_r25_v2.automation_state where tenant_id=p_tenant for update;
 if actual<>p_expected or (p_state->>'revision')::bigint<>p_expected+1 then raise exception 'Automation changed; retry from current state'; end if;
 update sellerpiece_r25_v2.automation_state set revision=p_expected+1,data=p_state,updated_at=now() where tenant_id=p_tenant;
 for t,key_name in select * from (values ('repricing_rules','rules'),('repricing_assignments','assignments'),('competitor_observations','observations'),('managed_campaigns','campaigns'),('ad_groups','adGroups'),('ad_targets','targets'),('search_term_performance','searchTerms'),('ppc_automation_rules','ppcRules'),('automation_execution_logs','executions'),('seller_approvals','approvals')) as mapping(t,k) loop
  append_only:=t in ('competitor_observations','automation_execution_logs','seller_approvals');
  for record in select value from jsonb_array_elements(coalesce(p_state->key_name,'[]')) loop
   record_id:=case when t='repricing_assignments' then record->>'productId' else record->>'id' end;
   if append_only then execute format('insert into sellerpiece_r25_v2.%I(tenant_id,id,data) values($1,$2,$3) on conflict do nothing',t) using p_tenant,record_id,record;
   else execute format('insert into sellerpiece_r25_v2.%I(tenant_id,id,data) values($1,$2,$3) on conflict(tenant_id,id) do update set data=excluded.data',t) using p_tenant,record_id,record; end if;
   if t='ad_targets' and record->>'kind' in ('Keyword','Negative keyword') then insert into sellerpiece_r25_v2.ad_keywords(tenant_id,id,data) values(p_tenant,record_id,record) on conflict(tenant_id,id) do update set data=excluded.data; end if;
   if t='automation_execution_logs' and record->>'module'='repricer' then
    insert into sellerpiece_r25_v2.repricing_events(tenant_id,id,data) values(p_tenant,record_id,record) on conflict do nothing;
    if record->>'action'='price' and record->>'status'='Applied (simulation)' then insert into sellerpiece_r25_v2.price_history(tenant_id,id,data) values(p_tenant,record_id,record) on conflict do nothing; end if;
   end if;
  end loop;
 end loop;
 insert into sellerpiece_r25_v2.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_state_saved',(p_expected+1)::text);
end $$;
revoke execute on function sellerpiece_r25_v2.save_automation_state(uuid,bigint,jsonb,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r25_v2.save_automation_state(uuid,bigint,jsonb,uuid) to service_role;
commit;

begin;
-- Preserve historical events while keeping the editable profile projection in
-- sync with the canonical, writer-authorized automation state transaction.
create function sellerpiece_r25_v2.prune_removed_repricing_profiles() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  delete from sellerpiece_r25_v2.repricing_rules r where r.tenant_id=new.tenant_id
    and not exists(select 1 from jsonb_array_elements(coalesce(new.data->'rules','[]'::jsonb)) x where x->>'id'=r.id);
  return new;
end $$;
create trigger prune_removed_repricing_profiles after update of data on sellerpiece_r25_v2.automation_state
for each row execute function sellerpiece_r25_v2.prune_removed_repricing_profiles();
revoke execute on function sellerpiece_r25_v2.prune_removed_repricing_profiles() from public,anon,authenticated;
grant execute on function sellerpiece_r25_v2.prune_removed_repricing_profiles() to service_role;
commit;
begin;
insert into sellerpiece_r25_v2.users values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into sellerpiece_r25_v2.tenants(id,name) values('11111111-1111-4111-8111-111111111111','Synthetic qualification'),('22222222-2222-4222-8222-222222222222','Foreign qualification');
insert into sellerpiece_r25_v2.memberships values('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','owner'),('22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','owner');
insert into sellerpiece_r25_v2.products(tenant_id,id,marketplace,currency,data) values('11111111-1111-4111-8111-111111111111','audit-0','IN','INR','{"synthetic":true}'),('22222222-2222-4222-8222-222222222222','foreign-product','IN','INR','{"synthetic":true}');
insert into sellerpiece_r25_v2.orders(tenant_id,id,marketplace,currency,order_date,data) values('11111111-1111-4111-8111-111111111111','retained-order','IN','INR','2026-10-22','{"productId":"audit-0","units":1}');
set local role service_role;
select sellerpiece_r25_v2.save_automation_state('11111111-1111-4111-8111-111111111111',0,'{"revision":1,"repricer":{"currency":"INR","enabled":true,"mode":"Recommendations","emergencyStop":false,"maxDailyChanges":1000,"maxBidChangeBps":1000,"maxBudgetChangeBps":1000,"maxDailyBudget":100000,"spendLimit":100000},"ppc":{"currency":"INR","enabled":false,"mode":"Read only","emergencyStop":false,"maxDailyChanges":20,"maxBidChangeBps":1000,"maxBudgetChangeBps":1000,"maxDailyBudget":100000,"spendLimit":100000},"protections":[{"kind":"SKU","value":"AUDIT-0"}],"rules":[{"id":"audit-rule","name":"Audit deterministic rule","enabled":true,"priority":10,"currency":"INR","scope":{"kind":"All","value":""},"strategy":"Match lowest","minPrice":5000,"maxPrice":15000,"minProfit":500,"marginBps":1000,"adjustment":100,"maxMoveBps":5000,"cooldownMinutes":30,"dailyLimit":5,"staleMinutes":60,"lookbackDays":14,"lowVelocity":1,"highVelocity":10,"fulfillment":"Any","increaseWithoutCompetition":false,"startHour":0,"endHour":24,"deadbandBps":0,"liquidationDate":"2026-11-01","targetStock":0}],"assignments":[{"productId":"audit-0","ruleIds":["audit-rule"],"enabled":true,"enrolled":true,"protected":false,"initialPrice":10000,"baselineVelocity":1},{"productId":"audit-1","ruleIds":["audit-rule"],"enabled":true,"enrolled":true,"protected":false,"initialPrice":10000,"baselineVelocity":1}],"models":[{"productId":"audit-0","currency":"INR","feeBps":1000,"taxBps":0,"fixedFee":0,"shipping":0,"packaging":0,"returns":0,"advertising":0,"confirmedAt":"2026-10-13T10:00:00.000Z","source":"Simulation","financial":{"version":1,"revision":1,"feeVersion":"synthetic-flat-v1","source":"Simulation","reference":"Explicit synthetic fixture; not Amazon fee rates","identity":{"tenantId":"fixture-seller","sellerId":"simulation-own","accountRevision":"simulation-1","productId":"audit-0","sku":"AUDIT-0","asin":"B000000000","marketplaceId":"A21TJRUUN4KGV","currency":"INR","fulfillment":"FBA","inputRevision":1},"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","validUntil":"2027-10-13T10:00:00.000Z","maxAgeDays":365,"required":["cogs","packaging","referral","fixed","fulfillment","shipping","tax","returns","advertising","discount","customerShipping"],"components":[{"id":"cogs","state":"Known","amount":3000,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"packaging","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"referral","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"fixed","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"fulfillment","state":"Not applicable","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"shipping","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"tax","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"returns","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"advertising","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"discount","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"customerShipping","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"}],"tax":{"treatment":"None","rateBps":0,"inputCredit":0},"fees":[{"id":"synthetic-variable","component":"referral","basis":"Item","bands":[{"from":0,"rateBps":1000,"fixed":0,"rounding":"Ceil"}]},{"id":"synthetic-fixed","component":"fixed","basis":"Item","bands":[{"from":0,"rateBps":0,"fixed":0,"rounding":"Ceil"}]}]}},{"productId":"audit-1","currency":"INR","feeBps":1000,"taxBps":0,"fixedFee":0,"shipping":0,"packaging":0,"returns":0,"advertising":0,"confirmedAt":"2026-10-13T10:00:00.000Z","source":"Simulation","financial":{"version":1,"revision":1,"feeVersion":"synthetic-flat-v1","source":"Simulation","reference":"Explicit synthetic fixture; not Amazon fee rates","identity":{"tenantId":"fixture-seller","sellerId":"simulation-own","accountRevision":"simulation-1","productId":"audit-1","sku":"AUDIT-1","asin":"B000000001","marketplaceId":"A21TJRUUN4KGV","currency":"INR","fulfillment":"FBA","inputRevision":1},"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","validUntil":"2027-10-13T10:00:00.000Z","maxAgeDays":365,"required":["cogs","packaging","referral","fixed","fulfillment","shipping","tax","returns","advertising","discount","customerShipping"],"components":[{"id":"cogs","state":"Known","amount":3000,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"packaging","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"referral","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"fixed","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"fulfillment","state":"Not applicable","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"shipping","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"tax","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"returns","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"advertising","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"discount","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"customerShipping","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"}],"tax":{"treatment":"None","rateBps":0,"inputCredit":0},"fees":[{"id":"synthetic-variable","component":"referral","basis":"Item","bands":[{"from":0,"rateBps":1000,"fixed":0,"rounding":"Ceil"}]},{"id":"synthetic-fixed","component":"fixed","basis":"Item","bands":[{"from":0,"rateBps":0,"fixed":0,"rounding":"Ceil"}]}]}}],"observations":[{"id":"obs-audit-0","productId":"audit-0","observedAt":"2026-10-13T10:00:00.000Z","source":"Simulation","ownPrice":10000,"ownLanded":10000,"ownFulfillment":"FBA","ownFeatured":false,"offers":[{"sellerId":"other","price":9000,"shipping":0,"fulfillment":"FBA","featured":true,"condition":"New","eligible":true}],"binding":{"tenantId":"fixture-seller","sellerId":"simulation-own","accountRevision":"simulation-1","productId":"audit-0","sku":"AUDIT-0","asin":"B000000000","marketplaceId":"A21TJRUUN4KGV","currency":"INR","fulfillment":"FBA","inputRevision":1},"quality":{"coverage":"Complete","eligibility":"Eligible","confidence":"Simulation","recoveryEvidence":{"verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Explicit complete synthetic market fixture","noCompetition":false}}},{"id":"obs-audit-1","productId":"audit-1","observedAt":"2026-10-13T10:00:00.000Z","source":"Simulation","ownPrice":10000,"ownLanded":10000,"ownFulfillment":"FBA","ownFeatured":false,"offers":[{"sellerId":"other","price":9000,"shipping":0,"fulfillment":"FBA","featured":true,"condition":"New","eligible":true}],"binding":{"tenantId":"fixture-seller","sellerId":"simulation-own","accountRevision":"simulation-1","productId":"audit-1","sku":"AUDIT-1","asin":"B000000001","marketplaceId":"A21TJRUUN4KGV","currency":"INR","fulfillment":"FBA","inputRevision":1},"quality":{"coverage":"Complete","eligibility":"Eligible","confidence":"Simulation","recoveryEvidence":{"verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Explicit complete synthetic market fixture","noCompetition":false}}}],"campaigns":[],"adGroups":[],"targets":[],"searchTerms":[],"ppcRules":[],"proposals":[],"executions":[{"id":"retained-price","module":"repricer","entityId":"audit-0","actor":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","createdAt":"2026-10-23T00:00:00Z","action":"price","status":"Applied (simulation)","before":10000,"after":9900,"reason":"Synthetic retained history"}],"approvals":[{"id":"approval-retained","proposalId":"legacy","actor":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","createdAt":"2026-10-23T00:00:00Z","before":100,"after":101,"revision":1}],"modelHistory":[{"productId":"audit-0","currency":"INR","feeBps":1000,"taxBps":0,"fixedFee":0,"shipping":0,"packaging":0,"returns":0,"advertising":0,"confirmedAt":"2026-10-13T10:00:00.000Z","source":"Simulation","financial":{"version":1,"revision":1,"feeVersion":"synthetic-flat-v1","source":"Simulation","reference":"Explicit synthetic fixture; not Amazon fee rates","identity":{"tenantId":"fixture-seller","sellerId":"simulation-own","accountRevision":"simulation-1","productId":"audit-0","sku":"AUDIT-0","asin":"B000000000","marketplaceId":"A21TJRUUN4KGV","currency":"INR","fulfillment":"FBA","inputRevision":1},"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","validUntil":"2027-10-13T10:00:00.000Z","maxAgeDays":365,"required":["cogs","packaging","referral","fixed","fulfillment","shipping","tax","returns","advertising","discount","customerShipping"],"components":[{"id":"cogs","state":"Known","amount":3000,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"packaging","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"referral","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"fixed","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"fulfillment","state":"Not applicable","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"shipping","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"tax","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"returns","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"advertising","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"discount","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"},{"id":"customerShipping","state":"Known","amount":0,"effectiveDate":"2026-10-13","verifiedAt":"2026-10-13T10:00:00.000Z","reference":"Synthetic fixture input"}],"tax":{"treatment":"None","rateBps":0,"inputCredit":0},"fees":[{"id":"synthetic-variable","component":"referral","basis":"Item","bands":[{"from":0,"rateBps":1000,"fixed":0,"rounding":"Ceil"}]},{"id":"synthetic-fixed","component":"fixed","basis":"Item","bands":[{"from":0,"rateBps":0,"fixed":0,"rounding":"Ceil"}]}]}}]}'::jsonb,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');commit;