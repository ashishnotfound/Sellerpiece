begin;
create or replace function public.import_seller_records(p_actor uuid,p_tenant uuid,p_records jsonb) returns void language plpgsql security invoker set search_path='' as $$
declare r jsonb; estimate jsonb; kind text; amount bigint; unit_cost bigint;
begin
 if not exists(select 1 from public.memberships m join public.account_profiles a on a.user_id=m.user_id where m.user_id=p_actor and m.tenant_id=p_tenant and m.role in ('owner','admin') and a.approval='approved') then raise exception 'Workspace access denied'; end if;
 if jsonb_array_length(coalesce(p_records->'products','[]'))+jsonb_array_length(coalesce(p_records->'orders','[]'))+jsonb_array_length(coalesce(p_records->'events','[]'))+jsonb_array_length(coalesce(p_records->'campaigns','[]'))>1000 then raise exception 'Import exceeds batch limit'; end if;
 perform 1 from public.tenants where id=p_tenant for update;
 for r in select value from jsonb_array_elements(coalesce(p_records->'products','[]')) loop
  if exists(select 1 from public.products where tenant_id=p_tenant and id=r->>'id' and (marketplace<>r->>'marketplace' or currency<>r->>'currency')) then raise exception 'Product marketplace and currency are immutable; use a new product ID'; end if;
  insert into public.products(tenant_id,id,marketplace,currency,data) values(p_tenant,r->>'id',r->>'marketplace',r->>'currency',r) on conflict(tenant_id,id) do update set data=excluded.data,marketplace=excluded.marketplace,currency=excluded.currency,updated_at=now();
  insert into public.cost_history(tenant_id,product_id,effective_date,unit_cost,currency) values(p_tenant,r->>'id','1970-01-01',(r->>'cost')::bigint,r->>'currency') on conflict(tenant_id,product_id,effective_date) do nothing;
 end loop;
 for r in select value from jsonb_array_elements(coalesce(p_records->'orders','[]')) loop
  if not exists(select 1 from public.products where tenant_id=p_tenant and id=r->>'productId' and marketplace=r->>'marketplace' and currency=r->>'currency') then raise exception 'Order product unavailable in workspace marketplace'; end if;
  insert into public.orders(tenant_id,id,marketplace,currency,order_date,data) values(p_tenant,r->>'id',r->>'marketplace',r->>'currency',(r->>'date')::date,r) on conflict(tenant_id,marketplace,id) do update set data=excluded.data,order_date=excluded.order_date,updated_at=now();
  insert into public.order_items(tenant_id,id,order_id,marketplace,product_id,units,data) values(p_tenant,(r->>'marketplace')||':'||(r->>'id'),r->>'id',r->>'marketplace',r->>'productId',(r->>'units')::integer,r) on conflict(tenant_id,id) do update set units=excluded.units,data=excluded.data,product_id=excluded.product_id;
  if r->>'status'='Cancelled' then
   delete from public.financial_events where tenant_id=p_tenant and marketplace=r->>'marketplace' and source in ('manual-order-estimate','configured-cogs') and id in ((r->>'id')||':sale',(r->>'id')||':cogs');
  else
   select h.unit_cost into unit_cost from public.cost_history h where h.tenant_id=p_tenant and h.product_id=r->>'productId' and h.effective_date<=(r->>'date')::date order by h.effective_date desc limit 1;
   foreach kind in array array['sale','cogs'] loop
    amount:=case when kind='sale' then (r->>'sales')::bigint else coalesce(unit_cost,0)*(r->>'units')::bigint end;
    estimate:=jsonb_build_object('id',(r->>'id')||':'||kind,'tenantId',p_tenant,'marketplace',r->>'marketplace','currency',r->>'currency','date',r->>'date','kind',kind,'amount',amount,'productId',r->>'productId','orderId',r->>'id','status','estimated','source',case when kind='sale' then 'manual-order-estimate' else 'configured-cogs' end,'componentKey',(r->>'id')||':'||(r->>'productId')||':'||kind);
    insert into public.financial_events(tenant_id,id,marketplace,currency,source,component_key,kind,amount,event_date,status,data) values(p_tenant,estimate->>'id',estimate->>'marketplace',estimate->>'currency',estimate->>'source',estimate->>'componentKey',kind,amount,(estimate->>'date')::date,'estimated',estimate) on conflict(tenant_id,marketplace,source,id) do update set data=excluded.data,amount=excluded.amount,event_date=excluded.event_date;
   end loop;
  end if;
 end loop;
 for r in select value from jsonb_array_elements(coalesce(p_records->'events','[]')) loop
  if r ? 'productId' and not exists(select 1 from public.products where tenant_id=p_tenant and id=r->>'productId' and marketplace=r->>'marketplace' and currency=r->>'currency') then raise exception 'Event product unavailable in workspace marketplace'; end if;
  if r ? 'orderId' and not exists(select 1 from public.orders where tenant_id=p_tenant and id=r->>'orderId' and marketplace=r->>'marketplace') then raise exception 'Event order unavailable'; end if;
  if r ? 'orderId' and r ? 'productId' and r->>'kind' in ('sale','cogs') then r:=r||jsonb_build_object('componentKey',(r->>'orderId')||':'||(r->>'productId')||':'||(r->>'kind')); end if;
  r:=r||jsonb_build_object('tenantId',p_tenant,'source','manual');
  insert into public.financial_events(tenant_id,id,marketplace,currency,source,component_key,kind,amount,event_date,status,data) values(p_tenant,r->>'id',r->>'marketplace',r->>'currency','manual',r->>'componentKey',r->>'kind',(r->>'amount')::bigint,(r->>'date')::date,r->>'status',r) on conflict(tenant_id,marketplace,source,id) do update set data=excluded.data,amount=excluded.amount,event_date=excluded.event_date,status=excluded.status,kind=excluded.kind,component_key=excluded.component_key;
 end loop;
 for r in select value from jsonb_array_elements(coalesce(p_records->'campaigns','[]')) loop
  if not exists(select 1 from public.products where tenant_id=p_tenant and id=r->>'productId' and marketplace=r->>'marketplace' and currency=r->>'currency') then raise exception 'Campaign product unavailable'; end if;
  insert into public.campaigns(tenant_id,id,data) values(p_tenant,r->>'id',r) on conflict(tenant_id,id) do update set data=excluded.data;
 end loop;
 insert into public.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'manual_records_imported','products_orders_finance_campaigns');
end $$;

commit;
