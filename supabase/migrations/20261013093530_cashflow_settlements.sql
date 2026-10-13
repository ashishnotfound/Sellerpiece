begin;
create table public.cash_entries (
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 id text not null, data jsonb not null,
 primary key(tenant_id,id),
 check((data->>'amount')::bigint between 0 and 100000000000),
 check(data->>'currency' in ('INR','USD')),
 check(data->>'direction' in ('In','Out'))
);
create unique index one_cash_receipt on public.cash_entries(tenant_id,(data->>'settlementId')) where data ? 'settlementId';
create index cash_by_date on public.cash_entries(tenant_id,(data->>'date'));
create table public.settlements (
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 id text not null, reference text not null, marketplace text not null, data jsonb not null,
 primary key(tenant_id,id), unique(tenant_id,marketplace,reference),
 check((data->>'expectedAmount')::bigint between -100000000000 and 100000000000),
 check(data->>'status' in ('Pending','Received')),
 check(data->>'currency' in ('INR','USD'))
);
do $$ declare t text; begin
 foreach t in array array['cash_entries','settlements'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('create policy tenant_read on public.%I for select to authenticated using(exists(select 1 from public.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',t,t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;
-- Receipt records cannot be rewritten or removed. Corrections are separate cash adjustments.
create function private.protect_cash_receipt() returns trigger language plpgsql set search_path='' as $$
begin
 if old.data ? 'settlementId' then raise exception 'Settlement receipt is final'; end if;
 if old.data->>'deleted'='true' then raise exception 'Removed cash request is final'; end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;
create trigger protect_cash_receipt before update or delete on public.cash_entries for each row execute function private.protect_cash_receipt();
create function private.protect_received_settlement() returns trigger language plpgsql set search_path='' as $$
begin
 if old.data->>'status'='Received' then raise exception 'Received settlement is final'; end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;
create trigger protect_received_settlement before update or delete on public.settlements for each row execute function private.protect_received_settlement();
create function public.receive_settlement(p_tenant uuid,p_id text,p_date date,p_amount bigint,p_actor uuid) returns void language plpgsql security invoker set search_path='' as $$
declare s jsonb;
begin
 if not exists(select 1 from public.memberships where tenant_id=p_tenant and user_id=p_actor and role in ('owner','admin')) then raise exception 'Writer access required'; end if;
 if p_amount not between -100000000000 and 100000000000 then raise exception 'Invalid receipt amount'; end if;
 select data into s from public.settlements where tenant_id=p_tenant and id=p_id for update;
 if s is null then raise exception 'Settlement unavailable'; end if;
 if s->>'status'='Received' then
  if (s->>'receivedAmount')::bigint=p_amount and (s->>'receivedDate')::date=p_date then return; end if;
  raise exception 'Receipt already recorded with different values';
 end if;
 insert into public.cash_entries(tenant_id,id,data) values(p_tenant,'settlement:'||p_id,jsonb_build_object('id','settlement:'||p_id,'settlementId',p_id,'name',s->>'reference','date',p_date,'amount',abs(p_amount),'direction',case when p_amount<0 then 'Out' else 'In' end,'category','Amazon payout','currency',s->>'currency','marketplace',s->>'marketplace'));
 update public.settlements set data=s||jsonb_build_object('status','Received','receivedDate',p_date,'receivedAmount',p_amount) where tenant_id=p_tenant and id=p_id;
 insert into public.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'settlement_received',p_id);
end $$;
revoke execute on function public.receive_settlement(uuid,text,date,bigint,uuid) from public,anon,authenticated;
grant execute on function public.receive_settlement(uuid,text,date,bigint,uuid) to service_role;
commit;
