begin;
create table public.catalog_sync_watermarks(
 tenant_id uuid not null references public.tenants(id) on delete cascade,marketplace text not null check(marketplace in ('IN','US')),seller_id text not null,last_success_at timestamptz not null,
 primary key(tenant_id,marketplace)
);
alter table public.catalog_sync_watermarks enable row level security;
revoke all on public.catalog_sync_watermarks from anon,authenticated;
grant select on public.catalog_sync_watermarks to authenticated;
grant all on public.catalog_sync_watermarks to service_role;
create policy tenant_read on public.catalog_sync_watermarks for select to authenticated using(exists(select 1 from public.memberships m where m.tenant_id=catalog_sync_watermarks.tenant_id and m.user_id=(select auth.uid())));
commit;
