begin;
-- Keep manual saved quantities independent from source snapshots. Clear only
-- the flags for quantities explicitly provided by the existing authorized edit.
create or replace function public.store_product_configuration(p_tenant uuid,p_id text,p_patch jsonb,p_effective date,p_actor uuid) returns void language plpgsql security invoker set search_path='' as $$
declare product_currency text;
begin
 update public.products set data=(data||p_patch)||case when data ? 'amazonMissing' and (p_patch ? 'stock' or p_patch ? 'inbound') then
  jsonb_build_object('amazonMissing',coalesce((select jsonb_agg(flag) from jsonb_array_elements_text(data->'amazonMissing') flag where not (flag in ('stock','inbound') and p_patch ? flag)),'[]'::jsonb)) else '{}'::jsonb end,
  updated_at=now() where tenant_id=p_tenant and id=p_id returning currency into product_currency;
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
