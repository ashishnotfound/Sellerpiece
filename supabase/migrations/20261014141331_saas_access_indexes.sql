begin;
create index oauth_states_tenant on private.oauth_states(tenant_id);
create index oauth_states_user on private.oauth_states(user_id);
create index account_profiles_workspace on public.account_profiles(default_workspace);
create index audit_logs_actor on public.audit_logs(actor_id);
create index audit_logs_workspace on public.audit_logs(tenant_id,created_at desc);
create index inventory_movements_product on public.inventory_movements(tenant_id,product_id);
create index order_items_product on public.order_items(tenant_id,product_id);
create index product_variations_product on public.product_variations(tenant_id,product_id);
create index reconciliations_workspace on public.reconciliations(tenant_id);
create index report_exports_actor on public.report_exports(actor_id);
drop policy tenant_write on public.saved_reports;
do $$declare action text;begin
 foreach action in array array['insert','update','delete'] loop
  execute format('create policy tenant_%s on public.saved_reports for %s to authenticated %s', action,action,case when action='insert' then 'with check(exists(select 1 from public.memberships m where m.tenant_id=saved_reports.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin'')))' when action='delete' then 'using(exists(select 1 from public.memberships m where m.tenant_id=saved_reports.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin'')))' else 'using(exists(select 1 from public.memberships m where m.tenant_id=saved_reports.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin''))) with check(exists(select 1 from public.memberships m where m.tenant_id=saved_reports.tenant_id and m.user_id=(select auth.uid()) and m.role in (''owner'',''admin'')))' end);
 end loop;
end $$;
commit;
