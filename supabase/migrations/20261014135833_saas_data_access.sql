begin;
create index events_tenant_period on public.financial_events(tenant_id,event_date);
create index costs_by_product_period on public.cost_history(tenant_id,product_id,effective_date desc);
create function public.import_seller_records(p_actor uuid,p_tenant uuid,p_records jsonb) returns void language plpgsql security invoker set search_path='' as $$
declare r jsonb;
begin
 if not exists(select 1 from public.memberships m join public.account_profiles a on a.user_id=m.user_id where m.user_id=p_actor and m.tenant_id=p_tenant and m.role in ('owner','admin') and a.approval='approved') then raise exception 'Workspace access denied'; end if;
 if jsonb_array_length(coalesce(p_records->'products','[]'))+jsonb_array_length(coalesce(p_records->'orders','[]'))+jsonb_array_length(coalesce(p_records->'events','[]'))+jsonb_array_length(coalesce(p_records->'campaigns','[]'))>1000 then raise exception 'Import exceeds batch limit'; end if;
 for r in select value from jsonb_array_elements(coalesce(p_records->'products','[]')) loop
  insert into public.products(tenant_id,id,marketplace,currency,data) values(p_tenant,r->>'id',r->>'marketplace',r->>'currency',r) on conflict(tenant_id,id) do update set data=excluded.data,marketplace=excluded.marketplace,currency=excluded.currency,updated_at=now();
  insert into public.cost_history(tenant_id,product_id,effective_date,unit_cost,currency) values(p_tenant,r->>'id','1970-01-01',(r->>'cost')::bigint,r->>'currency') on conflict(tenant_id,product_id,effective_date) do update set unit_cost=excluded.unit_cost,currency=excluded.currency;
 end loop;
 for r in select value from jsonb_array_elements(coalesce(p_records->'orders','[]')) loop
  if not exists(select 1 from public.products where tenant_id=p_tenant and id=r->>'productId' and marketplace=r->>'marketplace' and currency=r->>'currency') then raise exception 'Order product unavailable in workspace marketplace'; end if;
  insert into public.orders(tenant_id,id,marketplace,currency,order_date,data) values(p_tenant,r->>'id',r->>'marketplace',r->>'currency',(r->>'date')::date,r) on conflict(tenant_id,marketplace,id) do update set data=excluded.data,order_date=excluded.order_date,updated_at=now();
 end loop;
 for r in select value from jsonb_array_elements(coalesce(p_records->'events','[]')) loop
  if r ? 'productId' and not exists(select 1 from public.products where tenant_id=p_tenant and id=r->>'productId' and marketplace=r->>'marketplace' and currency=r->>'currency') then raise exception 'Event product unavailable in workspace marketplace'; end if;
  r:=r||jsonb_build_object('tenantId',p_tenant,'source','manual');
  insert into public.financial_events(tenant_id,id,marketplace,currency,source,component_key,kind,amount,event_date,status,data) values(p_tenant,r->>'id',r->>'marketplace',r->>'currency','manual',r->>'componentKey',r->>'kind',(r->>'amount')::bigint,(r->>'date')::date,r->>'status',r) on conflict(tenant_id,marketplace,source,id) do update set data=excluded.data,amount=excluded.amount,event_date=excluded.event_date,status=excluded.status;
 end loop;
 for r in select value from jsonb_array_elements(coalesce(p_records->'campaigns','[]')) loop
  if not exists(select 1 from public.products where tenant_id=p_tenant and id=r->>'productId' and marketplace=r->>'marketplace' and currency=r->>'currency') then raise exception 'Campaign product unavailable'; end if;
  insert into public.campaigns(tenant_id,id,data) values(p_tenant,r->>'id',r) on conflict(tenant_id,id) do update set data=excluded.data;
 end loop;
 insert into public.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'manual_records_imported','products_orders_finance_campaigns');
end $$;
revoke all on function public.import_seller_records(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.import_seller_records(uuid,uuid,jsonb) to service_role;
commit;
