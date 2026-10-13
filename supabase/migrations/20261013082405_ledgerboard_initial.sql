begin;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;

create table public.tenants (
 id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 1 and 100), created_at timestamptz not null default now()
);
create table public.memberships (
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null check(role in ('owner','admin','viewer')),
 primary key(tenant_id,user_id)
);
create index memberships_by_user on public.memberships(user_id,tenant_id);
alter table public.tenants enable row level security;
alter table public.memberships enable row level security;
create policy own_memberships on public.memberships for select to authenticated using(user_id=(select auth.uid()));
create policy member_tenants on public.tenants for select to authenticated using(exists(select 1 from public.memberships m where m.tenant_id=id and m.user_id=(select auth.uid())));
grant select on public.tenants,public.memberships to authenticated;
grant all on public.tenants,public.memberships to service_role;

create table public.products (
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 id text not null, marketplace text not null, currency text not null check(currency in ('INR','USD')),
 data jsonb not null, updated_at timestamptz not null default now(), primary key(tenant_id,id)
);
create table public.orders (
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 id text not null, marketplace text not null, currency text not null check(currency in ('INR','USD')),
 order_date date not null, data jsonb not null, updated_at timestamptz not null default now(), primary key(tenant_id,marketplace,id)
);
create index orders_by_period on public.orders(tenant_id,order_date);
create table public.financial_events (
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 id text not null, marketplace text not null, currency text not null check(currency in ('INR','USD')),
 source text not null, component_key text not null,
 kind text not null check(kind in ('sale','discount','refund','fees','cogs','advertising','shipping','tax','expense','reimbursement')),
 amount bigint not null check(amount between -9007199254740991 and 9007199254740991), event_date date not null,
 status text not null check(status in ('estimated','actual')), data jsonb not null,
 primary key(tenant_id,marketplace,source,id), created_at timestamptz not null default now()
);
create index events_by_period on public.financial_events(tenant_id,currency,event_date);
create index events_by_component on public.financial_events(tenant_id,marketplace,component_key,status);
create table public.expenses (tenant_id uuid not null references public.tenants(id) on delete cascade,id text not null,data jsonb not null,primary key(tenant_id,id));
create table public.campaigns (tenant_id uuid not null references public.tenants(id) on delete cascade,id text not null,data jsonb not null,primary key(tenant_id,id));
create table public.purchase_orders (tenant_id uuid not null references public.tenants(id) on delete cascade,id text not null,data jsonb not null,primary key(tenant_id,id));
create table public.preferences (tenant_id uuid primary key references public.tenants(id) on delete cascade,data jsonb not null default '{}');
create table public.dismissed_alerts (tenant_id uuid not null references public.tenants(id) on delete cascade,id text not null,primary key(tenant_id,id));
create table public.cost_history (tenant_id uuid not null references public.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),product_id text not null,effective_date date not null,unit_cost bigint not null check(unit_cost>=0),currency text not null,unique(tenant_id,product_id,effective_date),foreign key(tenant_id,product_id) references public.products(tenant_id,id));
create table public.inventory_snapshots (tenant_id uuid not null references public.tenants(id) on delete cascade,id text not null,observed_at timestamptz not null,data jsonb not null,primary key(tenant_id,id));
create table public.sync_jobs (tenant_id uuid not null references public.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),provider text not null,status text not null check(status in ('queued','running','succeeded','failed')),started_at timestamptz,finished_at timestamptz,checkpoint jsonb,error_code text,created_at timestamptz not null default now());
create index sync_jobs_by_tenant on public.sync_jobs(tenant_id,created_at desc);
create unique index one_running_job on public.sync_jobs(tenant_id,provider) where status in ('queued','running');
create table public.raw_imports (tenant_id uuid not null references public.tenants(id) on delete cascade,provider text not null,id text not null,imported_at timestamptz not null default now(),data jsonb not null,primary key(tenant_id,provider,id));
create table public.reconciliations (tenant_id uuid not null references public.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),currency text not null,period_start date not null,period_end date not null,expected_amount bigint not null,observed_amount bigint not null,status text not null check(status in ('unmatched','matched','review')),created_at timestamptz not null default now());
create table public.audit_logs (tenant_id uuid not null references public.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),actor_id uuid references auth.users(id),action text not null,entity text not null,created_at timestamptz not null default now());

do $$ declare table_name text; writable boolean; begin
 foreach table_name in array array['products','orders','financial_events','expenses','campaigns','purchase_orders','preferences','dismissed_alerts','cost_history','inventory_snapshots','sync_jobs','raw_imports','reconciliations','audit_logs'] loop
  execute format('alter table public.%I enable row level security',table_name);
  execute format('create policy tenant_read on public.%I for select to authenticated using(exists(select 1 from public.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',table_name,table_name);
  execute format('grant select on public.%I to authenticated',table_name);
  writable:=table_name=any(array['products','expenses','purchase_orders','preferences','dismissed_alerts']);
  if writable then
   execute format('create policy tenant_insert on public.%I for insert to authenticated with check(exists(select 1 from public.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin'')))',table_name,table_name);
   execute format('create policy tenant_update on public.%I for update to authenticated using(exists(select 1 from public.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin''))) with check(exists(select 1 from public.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin'')))',table_name,table_name,table_name);
   execute format('create policy tenant_delete on public.%I for delete to authenticated using(exists(select 1 from public.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin'')))',table_name,table_name);
   execute format('grant insert,update,delete on public.%I to authenticated',table_name);
  end if;
  execute format('grant all on public.%I to service_role',table_name);
 end loop;
end $$;

create table private.credentials (tenant_id uuid not null references public.tenants(id) on delete cascade,provider text not null check(provider in ('sp','ads')),encrypted_token text not null,seller_id text,region text not null,marketplace text not null,updated_at timestamptz not null default now(),primary key(tenant_id,provider));
create table private.oauth_states (state_hash text primary key,tenant_id uuid not null references public.tenants(id) on delete cascade,user_id uuid not null references auth.users(id),provider text not null,expires_at timestamptz not null,region text not null,marketplace text not null);
alter table private.credentials enable row level security;
alter table private.oauth_states enable row level security;
grant all on private.credentials,private.oauth_states to service_role;

-- RPC functions are invoker-scoped and executable only by the server service role.
create function public.store_oauth_state(p_hash text,p_tenant uuid,p_user uuid,p_provider text,p_region text,p_marketplace text) returns void language sql security invoker set search_path='' as $$insert into private.oauth_states values(p_hash,p_tenant,p_user,p_provider,now()+interval '10 minutes',p_region,p_marketplace)$$;
create function public.consume_oauth_state(p_hash text) returns setof private.oauth_states language sql security invoker set search_path='' as $$delete from private.oauth_states where state_hash=p_hash and expires_at>now() returning *$$;
create function public.store_credential(p_tenant uuid,p_provider text,p_token text,p_seller text,p_region text,p_marketplace text) returns void language sql security invoker set search_path='' as $$insert into private.credentials values(p_tenant,p_provider,p_token,p_seller,p_region,p_marketplace,now()) on conflict(tenant_id,provider) do update set encrypted_token=excluded.encrypted_token,seller_id=excluded.seller_id,region=excluded.region,marketplace=excluded.marketplace,updated_at=now()$$;
create function public.read_credential(p_tenant uuid,p_provider text) returns setof private.credentials language sql security invoker set search_path='' as $$select * from private.credentials where tenant_id=p_tenant and provider=p_provider$$;
revoke execute on function public.store_oauth_state(text,uuid,uuid,text,text,text),public.consume_oauth_state(text),public.store_credential(uuid,text,text,text,text,text),public.read_credential(uuid,text) from public,anon,authenticated;
grant execute on function public.store_oauth_state(text,uuid,uuid,text,text,text),public.consume_oauth_state(text),public.store_credential(uuid,text,text,text,text,text),public.read_credential(uuid,text) to service_role;

-- Inventory receipt is an atomic row-locked transaction, subject to caller RLS.
create function public.transition_purchase_order(p_tenant uuid,p_id text,p_status text) returns void language plpgsql security invoker set search_path='' as $$
declare po jsonb; product jsonb; current_status text; quantity int;
begin
 if p_status not in ('Ordered','Received') then raise exception 'Invalid status'; end if;
 select data into po from public.purchase_orders where tenant_id=p_tenant and id=p_id for update;
 if po is null then raise exception 'Purchase order unavailable'; end if;
 current_status:=po->>'status';quantity:=(po->>'quantity')::int;
 if current_status=p_status then return; end if;
 if current_status='Received' then raise exception 'Receipt is final'; end if;
 select data into product from public.products where tenant_id=p_tenant and id=po->>'productId' for update;
 if product is null then raise exception 'Product unavailable'; end if;
 if p_status='Ordered' then product:=jsonb_set(product,'{inbound}',to_jsonb(coalesce((product->>'inbound')::int,0)+quantity));
 else
  product:=jsonb_set(product,'{stock}',to_jsonb(coalesce((product->>'stock')::int,0)+quantity));
  if current_status='Ordered' then product:=jsonb_set(product,'{inbound}',to_jsonb(greatest(0,coalesce((product->>'inbound')::int,0)-quantity)));end if;
 end if;
 update public.products set data=product,updated_at=now() where tenant_id=p_tenant and id=po->>'productId';
 update public.purchase_orders set data=jsonb_set(po,'{status}',to_jsonb(p_status)) where tenant_id=p_tenant and id=p_id;
end $$;
revoke execute on function public.transition_purchase_order(uuid,text,text) from public,anon;
grant execute on function public.transition_purchase_order(uuid,text,text) to authenticated,service_role;
create function public.store_product_configuration(p_tenant uuid,p_id text,p_patch jsonb,p_effective date,p_actor uuid) returns void language plpgsql security invoker set search_path='' as $$
declare product_currency text;
begin
 update public.products set data=data||p_patch,updated_at=now() where tenant_id=p_tenant and id=p_id returning currency into product_currency;
 if not found then raise exception 'Product unavailable';end if;
 if p_patch ? 'cost' then
  insert into public.cost_history(tenant_id,product_id,effective_date,unit_cost,currency) values(p_tenant,p_id,p_effective,(p_patch->>'cost')::bigint,product_currency)
  on conflict(tenant_id,product_id,effective_date) do update set unit_cost=excluded.unit_cost;
 end if;
 insert into public.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'product_updated',p_id);
end $$;
revoke execute on function public.store_product_configuration(uuid,text,jsonb,date,uuid) from public,anon,authenticated;
grant execute on function public.store_product_configuration(uuid,text,jsonb,date,uuid) to service_role;
commit;
