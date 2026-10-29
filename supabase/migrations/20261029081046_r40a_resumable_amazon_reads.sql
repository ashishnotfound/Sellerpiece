begin;
-- Private pagination/leases never enter browser-readable sync receipts.
create table private.amazon_read_runs (
 id uuid primary key references public.sync_jobs(id), tenant_id uuid not null references public.tenants(id),
 actor_id uuid not null, binding jsonb not null, phase text not null default 'listings',
 cursor text, seen jsonb not null default '[]', pages integer not null default 0,
 lease uuid, lease_until timestamptz, ready_at timestamptz not null default now(),
 failures integer not null default 0, warnings jsonb not null default '[]'
);
alter table private.amazon_read_runs enable row level security;
revoke all on private.amazon_read_runs from public,anon,authenticated;
grant all on private.amazon_read_runs to service_role;

create function public.r40_amazon_read(p_tenant uuid,p_actor uuid,p_action text,p_job uuid default null,p_lease uuid default null,p_data jsonb default '{}') returns jsonb
language plpgsql security invoker set search_path='' as $$
declare r private.amazon_read_runs; j public.sync_jobs; v jsonb; prior jsonb; currency_code text; next_status text; token text; cost_amount bigint; result jsonb;
begin
 if not exists(select 1 from public.memberships m join public.account_profiles a on a.user_id=m.user_id where m.tenant_id=p_tenant and m.user_id=p_actor and m.role='owner' and a.approval='approved') then raise exception 'Configured owner access required'; end if;
 if p_action='start' then
  if p_data->>'marketplace' not in ('IN','US') or coalesce(p_data->>'sellerId','') !~ '^[A-Z0-9]{5,32}$' or (p_data->>'start')::date>(p_data->>'end')::date or (p_data->>'end')::date-(p_data->>'start')::date>31 then raise exception 'Invalid bounded import binding'; end if;
  insert into public.sync_jobs(tenant_id,provider,status,checkpoint) values(p_tenant,'sp','queued',jsonb_build_object('version','r40a','phase','listings','pages',0)) returning * into j;
  insert into private.amazon_read_runs(id,tenant_id,actor_id,binding) values(j.id,p_tenant,p_actor,p_data) returning * into r;
 else
  select * into r from private.amazon_read_runs where id=p_job and tenant_id=p_tenant and actor_id=p_actor for update;
  if not found then raise exception 'Owner import unavailable'; end if;
  select * into j from public.sync_jobs where id=r.id and tenant_id=p_tenant for update;
 end if;
 currency_code:=case when r.binding->>'marketplace'='IN' then 'INR' else 'USD' end;
 if p_action='claim' and j.status in ('queued','running') then
  if r.ready_at>clock_timestamp() or r.lease_until>clock_timestamp() then return jsonb_build_object('id',r.id,'waiting',true,'readyAt',greatest(r.ready_at,r.lease_until)); end if;
  update private.amazon_read_runs set lease=gen_random_uuid(),lease_until=clock_timestamp()+interval '45 seconds' where id=r.id returning * into r;
  update public.sync_jobs set status='running',started_at=coalesce(started_at,clock_timestamp()) where id=r.id;
  return to_jsonb(r);
 elsif p_action in ('commit','retry','fail','cancel') then
  if p_action<>'cancel' and (r.lease is distinct from p_lease or r.lease_until<=clock_timestamp()) then raise exception 'Import lease lost'; end if;
  if j.status not in ('queued','running') then raise exception 'Import already terminal'; end if;
  if p_action='commit' then
   if r.pages>=500 or length(p_data::text)>3000000 or jsonb_array_length(coalesce(p_data->'products','[]'))>1000 or jsonb_array_length(coalesce(p_data->'events','[]'))>5000 then raise exception 'Import page bound exceeded'; end if;
   token:=nullif(p_data->>'nextToken','');
   if token is not null and r.seen ? token then raise exception 'Repeated pagination token'; end if;
   for v in select value from jsonb_array_elements(coalesce(p_data->'products','[]')) loop
    if v->>'id'<>r.binding->>'marketplace'||':'||(v->>'sku') then raise exception 'Product binding mismatch'; end if;
    prior:=null;
    select data into prior from public.products where tenant_id=p_tenant and id=v->>'id' for update;
    if prior is null and v->>'existingOnly'='true' then p_data:=jsonb_set(p_data,'{warnings}',coalesce(p_data->'warnings','[]')||'"Inventory SKU lacks a catalog binding; source observation retained"'::jsonb); continue; end if;
    v:=(v-'cost'-'tags'-'group'-'leadDays'-'safetyDays'-'protected'-'existingOnly')||jsonb_build_object('marketplace',r.binding->>'marketplace','currency',currency_code);
    if prior is null then
     v:=jsonb_build_object('category','Amazon product','color','#a6b5c6','price',0,'cost',0,'stock',0,'inbound',0,'leadDays',30,'safetyDays',14,'tags','[]'::jsonb,'group','')||v;
    else
     if v ? 'amazonMissing' then v:=v-'amazonMissing'; end if;
     -- Missing flags are cleared only for values actually present in this page.
     v:=v||jsonb_build_object('amazonMissing',coalesce((select jsonb_agg(x) from jsonb_array_elements_text(coalesce(prior->'amazonMissing','[]')) x where not (v ? x)),'[]'::jsonb));
     v:=prior||v||jsonb_build_object('repricerInputRevision',coalesce((prior->>'repricerInputRevision')::integer,0)+1);
    end if;
    insert into public.products(tenant_id,id,marketplace,currency,data) values(p_tenant,v->>'id',r.binding->>'marketplace',currency_code,v) on conflict(tenant_id,id) do update set data=excluded.data,updated_at=clock_timestamp();
   end loop;
   for v in select value from jsonb_array_elements(coalesce(p_data->'orders','[]')) loop
    if v->>'marketplace'<>r.binding->>'marketplace' or v->>'currency'<>currency_code then raise exception 'Order currency/binding mismatch'; end if;
    insert into public.orders(tenant_id,id,marketplace,currency,order_date,data) values(p_tenant,v->>'id',v->>'marketplace',currency_code,(v->>'date')::date,v) on conflict(tenant_id,marketplace,id) do update set data=excluded.data,order_date=excluded.order_date,updated_at=clock_timestamp();
    if v->>'status'='Cancelled' then delete from public.financial_events where tenant_id=p_tenant and marketplace=r.binding->>'marketplace' and source in ('order-estimate','configured-cogs') and id in ((v->>'id')||':sale',(v->>'id')||':cogs'); end if;
    -- Import only known, effective COGS; never fabricate a zero-cost event.
    select unit_cost into cost_amount from public.cost_history where tenant_id=p_tenant and product_id=v->>'productId' and currency=currency_code and effective_date<=(v->>'date')::date order by effective_date desc limit 1;
    if cost_amount is not null and v->>'status'<>'Cancelled' then
     prior:=jsonb_build_object('id',(v->>'id')||':cogs','tenantId',p_tenant,'productId',v->>'productId','orderId',v->>'amazonOrderId','date',v->>'date','currency',currency_code,'marketplace',r.binding->>'marketplace','source','configured-cogs','componentKey',(v->>'amazonOrderId')||':'||(v->>'productId')||':cogs','kind','cogs','status','estimated','amount',cost_amount*(v->>'units')::bigint);
     insert into public.financial_events(tenant_id,id,marketplace,currency,source,component_key,kind,amount,event_date,status,data) values(p_tenant,prior->>'id',prior->>'marketplace',currency_code,'configured-cogs',prior->>'componentKey','cogs',(prior->>'amount')::bigint,(prior->>'date')::date,'estimated',prior) on conflict(tenant_id,marketplace,source,id) do update set amount=excluded.amount,data=excluded.data;
    end if;
   end loop;
   for v in select value from jsonb_array_elements(coalesce(p_data->'events','[]')) loop
    if v->>'marketplace'<>r.binding->>'marketplace' or v->>'currency'<>currency_code or v->>'source' not in ('amazon-finances','order-estimate') then raise exception 'Financial binding mismatch'; end if;
    v:=v||jsonb_build_object('tenantId',p_tenant);
    select data into prior from public.financial_events where tenant_id=p_tenant and marketplace=v->>'marketplace' and source=v->>'source' and id=v->>'id';
    if prior is not null and v->>'status'='actual' and (prior->>'amount'<>v->>'amount' or prior->>'kind'<>v->>'kind' or prior->>'currency'<>v->>'currency') then raise exception 'Conflicting actual event requires reconciliation'; end if;
    insert into public.financial_events(tenant_id,id,marketplace,currency,source,component_key,kind,amount,event_date,status,data) values(p_tenant,v->>'id',v->>'marketplace',currency_code,v->>'source',v->>'componentKey',v->>'kind',(v->>'amount')::bigint,(v->>'date')::date,v->>'status',v) on conflict(tenant_id,marketplace,source,id) do update set amount=excluded.amount,data=excluded.data where financial_events.status='estimated';
   end loop;
   for v in select value from jsonb_array_elements(coalesce(p_data->'raw','[]')) loop
    insert into public.raw_imports(tenant_id,provider,id,data,imported_at) values(p_tenant,v->>'provider',v->>'id',v->'data',clock_timestamp()) on conflict(tenant_id,provider,id) do update set data=excluded.data,imported_at=excluded.imported_at;
   end loop;
   update private.amazon_read_runs set phase=coalesce(p_data->>'phase',phase),cursor=token,seen=case when p_data->>'phase'<>phase then '[]'::jsonb when token is not null then seen||to_jsonb(token) else seen end,pages=pages+1,failures=0,warnings=warnings||coalesce(p_data->'warnings','[]'),lease=null,lease_until=null,ready_at=clock_timestamp()+make_interval(secs=>least(86400,greatest(0,coalesce((p_data->>'intervalMs')::numeric,1000)/1000))) where id=r.id returning * into r;
   next_status:=case when r.phase='done' then 'succeeded' else 'running' end;
  elsif p_action='retry' then
   update private.amazon_read_runs set failures=failures+1,lease=null,lease_until=null,ready_at=clock_timestamp()+make_interval(secs=>least(86400,greatest(1,coalesce((p_data->>'retryAfterMs')::numeric,5000)/1000))) where id=r.id returning * into r;
   next_status:=case when r.failures>=5 then 'failed' else 'running' end;
  else next_status:='failed'; end if;
  update public.sync_jobs set status=next_status,finished_at=case when next_status in ('succeeded','failed') then clock_timestamp() end,error_code=case when next_status='failed' then 'Read import stopped; review connection or retry with a new import' end,checkpoint=jsonb_build_object('version','r40a','phase',r.phase,'pages',r.pages,'warnings',r.warnings,'partial',jsonb_array_length(r.warnings)>0) where id=r.id returning * into j;
 elsif p_action not in ('status','start','claim') then raise exception 'Unknown import action'; end if;
 result:=jsonb_build_object('id',r.id,'status',j.status,'phase',r.phase,'pages',r.pages,'warnings',r.warnings,'readyAt',r.ready_at,'partial',jsonb_array_length(r.warnings)>0);
 return result;
end $$;
revoke all on function public.r40_amazon_read(uuid,uuid,text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.r40_amazon_read(uuid,uuid,text,uuid,uuid,jsonb) to service_role;
commit;
