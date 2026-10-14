begin;
-- Checking the managed session row revokes access immediately after logout,
-- even while the already-issued JWT is still within its expiry window.
create function private.active_seller_session() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.sessions s where s.user_id=(select auth.uid()) and s.id=case when (select auth.jwt()->>'session_id') ~ '^[a-fA-F0-9-]{36}$' then (select auth.jwt()->>'session_id')::uuid else null end)
$$;
revoke all on function private.active_seller_session() from public,anon;
grant usage on schema private to authenticated;
grant execute on function private.active_seller_session() to authenticated;
create table public.account_profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 full_name text not null default 'Seller' check(length(full_name) between 1 and 100),
 approval text not null default 'pending' check(approval in ('pending','approved','suspended')),
 default_workspace uuid references public.tenants(id) on delete set null,
 onboarding_completed boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.account_profiles enable row level security;
create policy own_profile on public.account_profiles for select to authenticated using(user_id=(select auth.uid()) and (select private.active_seller_session()));
grant select on public.account_profiles to authenticated;
grant all on public.account_profiles to service_role;
alter table public.tenants add column owner_id uuid references auth.users(id) on delete cascade;
alter table public.tenants add column updated_at timestamptz not null default now();
create index tenants_owner on public.tenants(owner_id);

-- A pending/suspended account cannot use even a previously issued JWT to read
-- or mutate tenant data. Existing tenant policies query these memberships.
drop policy own_memberships on public.memberships;
create policy own_memberships on public.memberships for select to authenticated
 using(user_id=(select auth.uid()) and (select private.active_seller_session()) and exists(select 1 from public.account_profiles a where a.user_id=(select auth.uid()) and a.approval='approved'));

-- Internal Auth trigger only: NEW is created by Supabase Auth, not a client
-- table mutation. No direct API execution privilege is granted. Metadata is
-- display-only; it never sets approval, role or tenant ownership.
create function private.bootstrap_seller(p_user uuid,p_name text) returns uuid
 language plpgsql security invoker set search_path='' as $$
declare workspace_id uuid;
begin
 perform 1 from auth.users where id=p_user for update;
 if not found then raise exception 'Account unavailable'; end if;
 select default_workspace into workspace_id from public.account_profiles where user_id=p_user;
 if found then return workspace_id; end if;
 insert into public.tenants(name,owner_id) values('Seller workspace',p_user) returning id into workspace_id;
 insert into public.memberships(tenant_id,user_id,role) values(workspace_id,p_user,'owner');
 insert into public.preferences(tenant_id,data) values(workspace_id,'{"businessName":"Seller workspace","timezone":"Asia/Calcutta","lowStockDays":30,"currency":"INR","country":"IN"}');
 insert into public.account_profiles(user_id,full_name,default_workspace) values(p_user,left(coalesce(nullif(trim(p_name),''),'Seller'),100),workspace_id);
 insert into public.audit_logs(tenant_id,actor_id,action,entity) values(workspace_id,p_user,'account_provisioned','workspace');
 return workspace_id;
end $$;
revoke all on function private.bootstrap_seller(uuid,text) from public,anon,authenticated;
grant execute on function private.bootstrap_seller(uuid,text) to service_role;
create function private.on_seller_signup() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform private.bootstrap_seller(new.id,coalesce(to_jsonb(new)->'raw_user_meta_data'->>'full_name','Seller'));
 return new;
end $$;
revoke all on function private.on_seller_signup() from public,anon,authenticated,service_role;
create trigger ledgerboard_new_account after insert on auth.users for each row execute function private.on_seller_signup();

create function public.ensure_seller_account(p_user uuid,p_name text) returns uuid language sql security invoker set search_path='' as $$select private.bootstrap_seller(p_user,p_name)$$;
revoke all on function public.ensure_seller_account(uuid,text) from public,anon,authenticated;
grant execute on function public.ensure_seller_account(uuid,text) to service_role;
create function public.complete_onboarding(p_user uuid,p_tenant uuid,p_name text,p_preferences jsonb) returns void
language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.account_profiles where user_id=p_user and approval='approved')
 or not exists(select 1 from public.memberships where tenant_id=p_tenant and user_id=p_user and role in ('owner','admin')) then raise exception 'Workspace access denied'; end if;
 if length(trim(p_name)) not between 1 and 100 or p_preferences->>'currency' not in ('INR','USD') or p_preferences->>'timezone' not in ('Asia/Calcutta','UTC','America/New_York') then raise exception 'Invalid workspace settings'; end if;
 update public.tenants set name=trim(p_name),updated_at=now() where id=p_tenant;
 insert into public.preferences(tenant_id,data) values(p_tenant,p_preferences) on conflict(tenant_id) do update set data=preferences.data||excluded.data;
 update public.account_profiles set onboarding_completed=true,updated_at=now() where user_id=p_user;
 insert into public.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_user,'onboarding_completed','workspace');
end $$;
revoke all on function public.complete_onboarding(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.complete_onboarding(uuid,uuid,text,jsonb) to service_role;

-- Relational additions reuse the canonical product/order/automation contracts.
create table public.order_items(tenant_id uuid not null references public.tenants(id) on delete cascade,id text not null,order_id text not null,marketplace text not null,product_id text not null,units integer not null check(units>0),data jsonb not null,primary key(tenant_id,id),foreign key(tenant_id,marketplace,order_id) references public.orders(tenant_id,marketplace,id),foreign key(tenant_id,product_id) references public.products(tenant_id,id));
create index order_items_by_order on public.order_items(tenant_id,marketplace,order_id);
create table public.product_variations(tenant_id uuid not null references public.tenants(id) on delete cascade,id text not null,product_id text not null,data jsonb not null,primary key(tenant_id,id),foreign key(tenant_id,product_id) references public.products(tenant_id,id));
create table public.inventory_movements(tenant_id uuid not null references public.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),product_id text not null,quantity integer not null check(quantity<>0),occurred_at timestamptz not null default now(),source text not null,data jsonb not null default '{}',foreign key(tenant_id,product_id) references public.products(tenant_id,id));
create index inventory_movements_period on public.inventory_movements(tenant_id,occurred_at desc);
create table public.notifications(tenant_id uuid not null references public.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),kind text not null,data jsonb not null,read_at timestamptz,created_at timestamptz not null default now());
create index notifications_by_workspace on public.notifications(tenant_id,created_at desc);
create table public.report_exports(tenant_id uuid not null references public.tenants(id) on delete cascade,id uuid primary key default gen_random_uuid(),actor_id uuid not null references auth.users(id),kind text not null,status text not null check(status in ('requested','downloaded','failed')),filter jsonb not null,created_at timestamptz not null default now());
create index report_exports_by_workspace on public.report_exports(tenant_id,created_at desc);
do $$declare t text;begin
 foreach t in array array['order_items','product_variations','inventory_movements','notifications','report_exports'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('create policy tenant_read on public.%I for select to authenticated using(exists(select 1 from public.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',t,t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;
-- Cloud default table privileges must not silently permit client mutations.
revoke all on all tables in schema public from anon,authenticated;
grant select on all tables in schema public to authenticated;
grant insert,update,delete on public.products,public.expenses,public.purchase_orders,public.preferences,public.dismissed_alerts,public.saved_reports to authenticated;
commit;
