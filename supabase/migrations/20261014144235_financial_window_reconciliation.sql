begin;
-- Reconcile actual replacements across all dates before period filtering.
create function public.financial_window(p_tenant uuid,p_start date,p_end date) returns setof public.financial_events language sql stable security invoker set search_path='' as $$
 select e.* from public.financial_events e
 where e.tenant_id=p_tenant and e.event_date between p_start and p_end
 and (e.status='actual' or not exists(
  select 1 from public.financial_events a where a.tenant_id=e.tenant_id and a.marketplace=e.marketplace and a.status='actual'
  and (a.component_key=e.component_key or (a.data->>'orderId'=e.data->>'orderId' and a.kind=e.kind and not (a.data ? 'productId')))
 ))
$$;
revoke all on function public.financial_window(uuid,date,date) from public,anon;
grant execute on function public.financial_window(uuid,date,date) to authenticated,service_role;
create index events_actual_order_totals on public.financial_events(tenant_id,marketplace,(data->>'orderId'),kind) where status='actual' and not(data ? 'productId');
commit;
