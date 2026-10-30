begin;
-- Canonical secret stays in private.credentials. This table holds only binding,
-- revision tombstones and a shared serverless verification-attempt budget.
create table private.amazon_connection_state (
 tenant_id uuid primary key references public.tenants(id) on delete cascade,
 owner_id uuid not null references auth.users(id), revision uuid not null default gen_random_uuid(),
 connected boolean not null default false, verified_at timestamptz, disconnected_at timestamptz,
 attempt_window timestamptz not null default clock_timestamp(), attempts integer not null default 0
);
alter table private.amazon_connection_state enable row level security;
revoke all on private.amazon_connection_state from public,anon,authenticated;
grant all on private.amazon_connection_state to service_role;

create function public.r40_amazon_connection(p_tenant uuid,p_actor uuid,p_action text,p_data jsonb default '{}') returns jsonb
language plpgsql security invoker set search_path='' as $$
declare s private.amazon_connection_state; c private.credentials; result jsonb;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,4001));
 if not private.listing_writer(p_actor,p_tenant) or not exists(select 1 from public.memberships m where m.tenant_id=p_tenant and m.user_id=p_actor and m.role='owner') then raise exception 'Owner access required'; end if;
 select * into s from private.amazon_connection_state where tenant_id=p_tenant for update;
 if s.tenant_id is not null and s.owner_id<>p_actor then raise exception 'Owner binding mismatch'; end if;
 if p_action='attempt' then
  insert into private.amazon_connection_state(tenant_id,owner_id) values(p_tenant,p_actor) on conflict do nothing;
  update private.amazon_connection_state set attempts=case when attempt_window<clock_timestamp()-interval '15 minutes' then 1 else attempts+1 end,attempt_window=case when attempt_window<clock_timestamp()-interval '15 minutes' then clock_timestamp() else attempt_window end where tenant_id=p_tenant returning * into s;
  return jsonb_build_object('allowed',s.attempts<=10,'revision',s.revision,'connected',s.connected);
 elsif p_action in ('save','disconnect','verified') then
  if s.tenant_id is null or s.revision::text is distinct from p_data->>'expectedRevision' then raise exception 'Connection changed'; end if;
  if p_action='verified' then
   if not s.connected then raise exception 'Connection disconnected'; end if;
   update private.amazon_connection_state set verified_at=clock_timestamp() where tenant_id=p_tenant returning * into s;
  else
   update public.sync_jobs j set status='failed',finished_at=clock_timestamp(),error_code='Connection changed; start a new import' where j.tenant_id=p_tenant and j.status in ('queued','running') and exists(select 1 from private.amazon_read_runs r where r.id=j.id);
   update private.amazon_read_runs set lease=null,lease_until=null where tenant_id=p_tenant;
   if p_action='save' then
    if coalesce(p_data->>'sellerId','') !~ '^[A-Z0-9]{5,32}$' or p_data->>'marketplace' not in ('IN','US') or coalesce(p_data->>'encryptedToken','') !~ '^v1\.' or length(p_data->>'encryptedToken')>50000 then raise exception 'Invalid credential envelope'; end if;
    insert into private.credentials(tenant_id,provider,encrypted_token,seller_id,region,marketplace,updated_at) values(p_tenant,'sp',p_data->>'encryptedToken',p_data->>'sellerId',case when p_data->>'marketplace'='IN' then 'EU' else 'NA' end,p_data->>'marketplace',clock_timestamp()) on conflict(tenant_id,provider) do update set encrypted_token=excluded.encrypted_token,seller_id=excluded.seller_id,region=excluded.region,marketplace=excluded.marketplace,updated_at=excluded.updated_at;
    update private.amazon_connection_state set connected=true,revision=(p_data->>'revision')::uuid,verified_at=clock_timestamp(),disconnected_at=null where tenant_id=p_tenant returning * into s;
   else
    delete from private.credentials where tenant_id=p_tenant and provider='sp';
    update private.amazon_connection_state set connected=false,revision=gen_random_uuid(),verified_at=null,disconnected_at=clock_timestamp() where tenant_id=p_tenant returning * into s;
   end if;
  end if;
  insert into public.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'amazon_private_'||p_action,'amazon_connection');
 elsif p_action<>'read' then raise exception 'Unknown connection action'; end if;
 if s.tenant_id is null then return null; end if;
 select * into c from private.credentials where tenant_id=p_tenant and provider='sp';
 result:=jsonb_build_object('revision',s.revision,'connected',s.connected,'disconnected',s.disconnected_at is not null,'verified_at',s.verified_at,'encrypted_token',c.encrypted_token,'seller_id',c.seller_id,'marketplace',c.marketplace,'last_completed_sync',(select max(j.finished_at) from public.sync_jobs j join private.amazon_read_runs r on r.id=j.id where j.tenant_id=p_tenant and j.status='succeeded' and r.binding->>'connectionRevision'=s.revision::text));
 return result;
end $$;
revoke all on function public.r40_amazon_connection(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.r40_amazon_connection(uuid,uuid,text,jsonb) to service_role;

alter table private.amazon_read_runs add column metrics jsonb not null default '{"processed":0,"apiCalls":0,"retries":0,"throttles":0}';
-- Reuse the qualified atomic importer unchanged; fence it inside the same
-- transaction lock used by replacement/disconnect, including leased commits.
alter function public.r40_amazon_read(uuid,uuid,text,uuid,uuid,jsonb) set schema private;
alter function private.r40_amazon_read(uuid,uuid,text,uuid,uuid,jsonb) rename to r40_amazon_read_engine;
create function public.r40_amazon_read(p_tenant uuid,p_actor uuid,p_action text,p_job uuid default null,p_lease uuid default null,p_data jsonb default '{}') returns jsonb
language plpgsql security invoker set search_path='' as $$
declare s private.amazon_connection_state; r private.amazon_read_runs; result jsonb; n integer;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text,4001));
 select * into s from private.amazon_connection_state where tenant_id=p_tenant;
 if p_action not in ('status','cancel') and s.tenant_id is not null and (s.connected or s.disconnected_at is not null) then
  if p_action='start' then
   if not s.connected or s.owner_id<>p_actor or p_data->>'connectionRevision' is distinct from s.revision::text then raise exception 'Connection revision changed'; end if;
  else
   select * into r from private.amazon_read_runs where id=p_job and tenant_id=p_tenant and actor_id=p_actor;
   if not s.connected or s.owner_id<>p_actor or r.binding->>'connectionRevision' is distinct from s.revision::text then raise exception 'Connection revision changed'; end if;
  end if;
 end if;
 result:=private.r40_amazon_read_engine(p_tenant,p_actor,p_action,p_job,p_lease,p_data);
 if p_action='start' then
  -- Listings also supplies merchant availability. FBA/Orders/Finance are optional.
  if p_data ? 'datasets' then
   update private.amazon_read_runs set phase=coalesce((select value from jsonb_array_elements_text(p_data->'datasets') with ordinality a(value,ord) order by ord limit 1),'listings') where id=(result->>'id')::uuid;
   result:=private.r40_amazon_read_engine(p_tenant,p_actor,'status',(result->>'id')::uuid,null,'{}');
  end if;
 elsif p_action in ('commit','retry') then
  n:=case when p_action='commit' then jsonb_array_length(coalesce(p_data->'products','[]'))+jsonb_array_length(coalesce(p_data->'orders','[]'))+jsonb_array_length(coalesce(p_data->'events','[]')) else 0 end;
  update private.amazon_read_runs set metrics=jsonb_build_object('processed',coalesce((metrics->>'processed')::integer,0)+n,'apiCalls',coalesce((metrics->>'apiCalls')::integer,0)+coalesce((p_data->>'apiCalls')::integer,0),'retries',coalesce((metrics->>'retries')::integer,0)+case when p_action='retry' then 1 else 0 end,'throttles',coalesce((metrics->>'throttles')::integer,0)+case when p_data->>'throttled'='true' then 1 else 0 end) where id=p_job and tenant_id=p_tenant;
 end if;
 if not (result ? 'lease') then
  select * into r from private.amazon_read_runs where id=(result->>'id')::uuid and tenant_id=p_tenant and actor_id=p_actor;
  result:=result||jsonb_build_object('metrics',r.metrics,'startedAt',(select started_at from public.sync_jobs where id=r.id),'finishedAt',(select finished_at from public.sync_jobs where id=r.id));
 end if;
 return result;
end $$;
revoke all on function public.r40_amazon_read(uuid,uuid,text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.r40_amazon_read(uuid,uuid,text,uuid,uuid,jsonb) to service_role;
commit;
