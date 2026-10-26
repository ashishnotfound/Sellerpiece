begin;
-- Server-only durable intent. Browser recovery stores identifiers, never bodies.
create table if not exists public.automation_v325_operations (
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 id uuid not null, actor_id uuid not null references auth.users(id),
 payload jsonb, offers boolean not null default false, intent_hash text, action_type text,
 state text not null check(state in ('pending','completed','cancelled','expired')),
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default clock_timestamp()+interval '24 hours',
 primary key(tenant_id,id),
 check(state<>'pending' or (payload is not null and intent_hash is not null))
);
alter table public.automation_v325_operations enable row level security;
revoke all on public.automation_v325_operations from public,anon,authenticated,service_role;
grant select,insert,update on public.automation_v325_operations to service_role;
create index if not exists automation_v325_actor_pending on public.automation_v325_operations(tenant_id,actor_id,created_at) where state='pending';

create or replace function public.automation_v325_operation(p_tenant uuid,p_actor uuid,p_event uuid,p_resume boolean default false) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare o public.automation_v325_operations; r public.automation_v3_receipts; result jsonb;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,p_resume);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 select * into o from public.automation_v325_operations where tenant_id=p_tenant and id=p_event for update;
 if not found then return jsonb_build_object('eventId',p_event,'status','missing');end if;
 if o.actor_id<>p_actor then raise exception 'Operation unavailable';end if;
 select * into r from public.automation_v3_receipts where tenant_id=p_tenant and id=p_event;
 if found then
  if r.intent_hash is distinct from o.intent_hash then raise exception 'Idempotency intent changed';end if;
  return jsonb_build_object('eventId',p_event,'status','completed','actionType',o.action_type,'receipt',r.response);
 end if;
 if o.state='pending' and o.expires_at<=clock_timestamp() then
  update public.automation_v325_operations set state='expired',payload=null where tenant_id=p_tenant and id=p_event;
  o.state:='expired';
 end if;
 result:=jsonb_build_object('eventId',p_event,'status',o.state,'actionType',o.action_type,'offers',o.offers,'createdAt',o.created_at);
 if p_resume and o.state='pending' then result:=result||jsonb_build_object('payload',o.payload);end if;
 return result;
end $$;

create or replace function public.automation_v325_prepare(p_tenant uuid,p_actor uuid,p_event uuid,p_payload jsonb,p_offers boolean default false) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare o public.automation_v325_operations; hash text;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 -- The existing bounded writer locks this header before its receipt. Share its
 -- lock even for unknown IDs, so cancellation cannot race an absent operation.
 perform 1 from public.automation_v3_control where tenant_id=p_tenant and active for update;
 if not found then raise exception 'Normalized authority unavailable';end if;
 if p_event is null or p_payload is null or jsonb_typeof(p_payload)<>'object' or p_offers is null
 or p_payload->>'eventId' is distinct from p_event::text or octet_length(p_payload::text)>262144 then raise exception 'Invalid operation payload';end if;
 hash:=encode(sha256(convert_to(jsonb_build_object('actor',p_actor,'intent',(p_payload-'eventId')||case when p_offers then '{"operation":"observation"}'::jsonb else '{}'::jsonb end)::text,'UTF8')),'hex');
 select * into o from public.automation_v325_operations where tenant_id=p_tenant and id=p_event for update;
 if found then
  if o.actor_id<>p_actor then raise exception 'Operation unavailable';end if;
  if o.state in ('cancelled','expired') then raise exception 'Operation %',o.state;end if;
  if o.intent_hash is distinct from hash or o.offers<>p_offers then raise exception 'Idempotency intent changed';end if;
  return public.automation_v325_operation(p_tenant,p_actor,p_event,true);
 end if;
 if exists(select 1 from public.automation_v3_receipts where tenant_id=p_tenant and id=p_event) then raise exception 'Operation event unavailable';end if;
 -- Bounded cleanup keeps expired request bodies out of pending discovery.
 update public.automation_v325_operations set state='expired',payload=null where tenant_id=p_tenant and id in
 (select id from public.automation_v325_operations where tenant_id=p_tenant and actor_id=p_actor and state='pending' and expires_at<=clock_timestamp() order by created_at limit 100);
 -- Stopping remains available even when another device fills the recovery queue.
 if p_payload->'action' is distinct from '{"type":"stop"}'::jsonb and
 (select count(*) from public.automation_v325_operations where tenant_id=p_tenant and actor_id=p_actor and state='pending')>=50 then raise exception 'Pending operation capacity exceeded';end if;
 insert into public.automation_v325_operations(tenant_id,id,actor_id,payload,offers,intent_hash,state,action_type) values(p_tenant,p_event,p_actor,p_payload,p_offers,hash,'pending',p_payload->'action'->>'type');
 return public.automation_v325_operation(p_tenant,p_actor,p_event,true);
end $$;

create or replace function public.automation_v325_cancel(p_tenant uuid,p_actor uuid,p_event uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare o public.automation_v325_operations;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 perform 1 from public.automation_v3_control where tenant_id=p_tenant for update;
 if not found then raise exception 'Normalized authority unavailable';end if;
 select * into o from public.automation_v325_operations where tenant_id=p_tenant and id=p_event for update;
 if found then
  if o.actor_id<>p_actor then raise exception 'Operation unavailable';end if;
  if exists(select 1 from public.automation_v3_receipts where tenant_id=p_tenant and id=p_event) then return public.automation_v325_operation(p_tenant,p_actor,p_event,false);end if;
  if o.state='pending' then
   update public.automation_v325_operations set state='cancelled',payload=null where tenant_id=p_tenant and id=p_event;
   insert into public.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_v325_cancelled',p_event::text);
  end if;
 else
  if exists(select 1 from public.automation_v3_receipts where tenant_id=p_tenant and id=p_event) then raise exception 'Operation event unavailable';end if;
  insert into public.automation_v325_operations(tenant_id,id,actor_id,state) values(p_tenant,p_event,p_actor,'cancelled');
  insert into public.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_v325_cancelled',p_event::text);
 end if;
 return public.automation_v325_operation(p_tenant,p_actor,p_event,false);
end $$;

create or replace function public.automation_v325_pending(p_tenant uuid,p_actor uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,false);
 return (select coalesce(jsonb_agg(jsonb_build_object('eventId',id,'offers',offers,'createdAt',created_at,'status',case when expires_at<=clock_timestamp() then 'expired' else state end) order by created_at),'[]') from
 (select * from public.automation_v325_operations where tenant_id=p_tenant and actor_id=p_actor and state='pending' order by created_at limit 50) o);
end $$;

-- Existing writers insert the receipt in the same transaction as every effect.
-- Retain this guard during API rollback: a late legacy request must stay fenced.
create or replace function private.automation_v325_receipt_guard() returns trigger
language plpgsql security invoker set search_path='' as $$
declare o public.automation_v325_operations;
begin
 select * into o from public.automation_v325_operations where tenant_id=new.tenant_id and id=new.id for update;
 if not found then return new;end if;
 if o.state<>'pending' then raise exception 'Operation %',o.state;end if;
 if o.expires_at<=clock_timestamp() then raise exception 'Operation expired';end if;
 if o.intent_hash is distinct from new.intent_hash then raise exception 'Idempotency intent changed';end if;
 update public.automation_v325_operations set state='completed',payload=null where tenant_id=new.tenant_id and id=new.id;
 return new;
end $$;
do $$ begin
 if not exists(select 1 from pg_catalog.pg_trigger where tgrelid='public.automation_v3_receipts'::regclass and tgname='automation_v325_receipt_guard') then
  create trigger automation_v325_receipt_guard before insert on public.automation_v3_receipts for each row execute function private.automation_v325_receipt_guard();
 end if;
end $$;
revoke all on function private.automation_v325_receipt_guard() from public,anon,authenticated;
grant execute on function private.automation_v325_receipt_guard() to service_role;
revoke all on function public.automation_v325_prepare(uuid,uuid,uuid,jsonb,boolean),public.automation_v325_operation(uuid,uuid,uuid,boolean),public.automation_v325_cancel(uuid,uuid,uuid),public.automation_v325_pending(uuid,uuid) from public,anon,authenticated;
grant execute on function public.automation_v325_prepare(uuid,uuid,uuid,jsonb,boolean),public.automation_v325_operation(uuid,uuid,uuid,boolean),public.automation_v325_cancel(uuid,uuid,uuid),public.automation_v325_pending(uuid,uuid) to service_role;
commit;
