begin;
alter table public.cost_history
  add column zero_reviewed_by uuid,
  add column zero_reviewed_at timestamptz;

-- Old zero rows remain unreviewed. A replacement at the same date is auditable.
create table public.cost_history_revisions (
  id bigint generated always as identity primary key,
  tenant_id uuid not null,
  product_id text not null,
  effective_date date not null,
  old_unit_cost bigint not null,
  old_zero_reviewed_by uuid,
  old_zero_reviewed_at timestamptz,
  new_unit_cost bigint not null,
  currency text not null,
  actor_id uuid not null,
  changed_at timestamptz not null default now()
);
create index cost_history_revisions_tenant_product on public.cost_history_revisions(tenant_id,product_id,effective_date,changed_at desc);
alter table public.cost_history_revisions enable row level security;
revoke all on public.cost_history_revisions from public, anon, authenticated;
grant select, insert on public.cost_history_revisions to service_role;
grant usage, select on sequence public.cost_history_revisions_id_seq to service_role;

create or replace function public.store_product_configuration(p_tenant uuid,p_id text,p_patch jsonb,p_effective date,p_actor uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare product_currency text; old_cost bigint; new_cost bigint;
  old_reviewer uuid; old_reviewed_at timestamptz;
begin
 if p_patch ? 'cost' then
  new_cost := (p_patch->>'cost')::bigint;
  if new_cost < 0 or (new_cost = 0 and p_patch->>'zeroCostConfirmed' is distinct from 'true') then
   raise exception 'Zero cost requires explicit review';
  end if;
 end if;
 update public.products set data=(data||(p_patch - 'zeroCostConfirmed'))||
   case when data ? 'amazonMissing' and (p_patch ? 'stock' or p_patch ? 'inbound') then
     jsonb_build_object('amazonMissing',coalesce((select jsonb_agg(flag)
       from jsonb_array_elements_text(data->'amazonMissing') flag
       where not (flag in ('stock','inbound') and p_patch ? flag)),'[]'::jsonb))
   else '{}'::jsonb end,updated_at=now()
   where tenant_id=p_tenant and id=p_id returning currency into product_currency;
 if not found then raise exception 'Product unavailable'; end if;
 if p_patch ? 'cost' then
  select unit_cost,zero_reviewed_by,zero_reviewed_at into old_cost,old_reviewer,old_reviewed_at from public.cost_history
    where tenant_id=p_tenant and product_id=p_id and effective_date=p_effective for update;
  if found then
   insert into public.cost_history_revisions(tenant_id,product_id,effective_date,old_unit_cost,old_zero_reviewed_by,old_zero_reviewed_at,new_unit_cost,currency,actor_id)
   values(p_tenant,p_id,p_effective,old_cost,old_reviewer,old_reviewed_at,new_cost,product_currency,p_actor);
  end if;
  insert into public.cost_history(tenant_id,product_id,effective_date,unit_cost,currency,zero_reviewed_by,zero_reviewed_at)
  values(p_tenant,p_id,p_effective,new_cost,product_currency,
    case when new_cost=0 then p_actor else null end,case when new_cost=0 then now() else null end)
  on conflict(tenant_id,product_id,effective_date) do update set unit_cost=excluded.unit_cost,
    zero_reviewed_by=excluded.zero_reviewed_by,zero_reviewed_at=excluded.zero_reviewed_at;
 end if;
 insert into public.audit_logs(tenant_id,actor_id,action,entity)
 values(p_tenant,p_actor,'product_updated',p_id);
end $$;
revoke execute on function public.store_product_configuration(uuid,text,jsonb,date,uuid) from public,anon,authenticated;
grant execute on function public.store_product_configuration(uuid,text,jsonb,date,uuid) to service_role;

-- R4's resumable page importer writes configured COGS inside SQL. Reject an
-- unreviewed legacy zero at that shared persistence boundary without changing
-- the import cursor, source order, or existing historical event records.
create function private.require_reviewed_zero_cogs() returns trigger
language plpgsql security invoker set search_path='' as $$
declare reviewed boolean;
begin
 if new.source='configured-cogs' and new.kind='cogs' and new.amount=0 then
  select unit_cost=0 and zero_reviewed_by is not null and zero_reviewed_at is not null
    into reviewed from public.cost_history
    where tenant_id=new.tenant_id and product_id=new.data->>'productId'
      and currency=new.currency and effective_date<=new.event_date
    order by effective_date desc limit 1;
  if not coalesce(reviewed,false) then return null; end if;
 end if;
 return new;
end $$;
revoke all on function private.require_reviewed_zero_cogs() from public,anon,authenticated;
grant execute on function private.require_reviewed_zero_cogs() to service_role;
create trigger require_reviewed_zero_cogs before insert or update on public.financial_events
for each row execute function private.require_reviewed_zero_cogs();
commit;
