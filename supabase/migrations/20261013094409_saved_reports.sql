begin;
create table public.saved_reports (
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 id text not null, data jsonb not null, primary key(tenant_id,id)
);
alter table public.saved_reports enable row level security;
create policy tenant_read on public.saved_reports for select to authenticated using(exists(select 1 from public.memberships m where m.tenant_id=saved_reports.tenant_id and m.user_id=(select auth.uid())));
create policy tenant_write on public.saved_reports for all to authenticated using(exists(select 1 from public.memberships m where m.tenant_id=saved_reports.tenant_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin'))) with check(exists(select 1 from public.memberships m where m.tenant_id=saved_reports.tenant_id and m.user_id=(select auth.uid()) and m.role in ('owner','admin')));
grant select,insert,update,delete on public.saved_reports to authenticated;
grant all on public.saved_reports to service_role;
commit;
