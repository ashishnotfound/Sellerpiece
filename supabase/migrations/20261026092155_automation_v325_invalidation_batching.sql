begin;
-- Profiled bulk product UPDATE only. Other inputs retain their existing guards.
-- Transition tables retain all updated rows. Stable keys are incremented once;
-- key/tenant moves continue through the original row guard (old and new scope).
-- A moved key can overlap another row's old/new key. Record only those rare
-- moves in owner-only transactional scratch, then exclude every moved key.
-- Successful statements delete their scratch; statement/transaction failure
-- rolls it back. Trigger depth keeps nested statements independent.
create table private.automation_v325_moved_products(
 transaction_id xid8 not null,depth int not null,tenant_id uuid not null,product_id text not null,
 primary key(transaction_id,depth,tenant_id,product_id)
);
alter table private.automation_v325_moved_products enable row level security;
revoke all on private.automation_v325_moved_products from public,anon,authenticated,service_role;
create function private.automation_v325_capture_product_move() returns trigger
language plpgsql security definer set search_path='' as $$begin
 insert into private.automation_v325_moved_products values
 (pg_current_xact_id(),pg_trigger_depth(),old.tenant_id,old.id),(pg_current_xact_id(),pg_trigger_depth(),new.tenant_id,new.id) on conflict do nothing;
 return new;
end $$;
revoke all on function private.automation_v325_capture_product_move() from public,anon,authenticated;
grant execute on function private.automation_v325_capture_product_move() to service_role;
create function private.automation_v325_product_update() returns trigger
language plpgsql security definer set search_path='' as $$
declare tenant uuid;
begin
 for tenant in select distinct n.tenant_id from new_rows n join old_rows o on o.tenant_id=n.tenant_id and o.id=n.id
 where not exists(select 1 from private.automation_v325_moved_products m where m.transaction_id=pg_current_xact_id() and m.depth=pg_trigger_depth() and m.tenant_id=n.tenant_id and m.product_id=n.id) order by n.tenant_id loop
  -- Keep activation serialization even when there is no active header.
  perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||tenant::text,0));
  if current_setting('role',true) in ('anon','authenticated') and not exists(
   select 1 from public.memberships m join public.account_profiles a on a.user_id=m.user_id
   where m.tenant_id=tenant and m.user_id=(select auth.uid()) and m.role in ('owner','admin') and a.approval='approved' and (select private.active_seller_session())) then raise exception 'Workspace access denied';end if;
  perform 1 from public.automation_v3_control where tenant_id=tenant and active for update;
  if not found then continue;end if;
  insert into public.automation_v3_listings as target(tenant_id,product_id,version)
  select tenant,n.id,1 from new_rows n join old_rows o on o.tenant_id=n.tenant_id and o.id=n.id where n.tenant_id=tenant
  and not exists(select 1 from private.automation_v325_moved_products m where m.transaction_id=pg_current_xact_id() and m.depth=pg_trigger_depth() and m.tenant_id=n.tenant_id and m.product_id=n.id) order by n.id
  on conflict(tenant_id,product_id) do update set version=target.version+1;
 end loop;
 delete from private.automation_v325_moved_products where transaction_id=pg_current_xact_id() and depth=pg_trigger_depth();
 return null;
end $$;
revoke all on function private.automation_v325_product_update() from public,anon,authenticated;
grant execute on function private.automation_v325_product_update() to service_role;
drop trigger automation_v3_product_input on public.products;
create trigger automation_v3_product_input after insert or delete on public.products for each row execute function private.automation_v3_invalidate();
create trigger automation_v325_product_capture after update on public.products for each row
when(old.tenant_id is distinct from new.tenant_id or old.id is distinct from new.id) execute function private.automation_v325_capture_product_move();
create trigger automation_v325_product_move after update on public.products for each row
when(old.tenant_id is distinct from new.tenant_id or old.id is distinct from new.id) execute function private.automation_v3_invalidate();
create trigger automation_v325_product_update after update on public.products referencing old table as old_rows new table as new_rows
for each statement execute function private.automation_v325_product_update();
commit;
