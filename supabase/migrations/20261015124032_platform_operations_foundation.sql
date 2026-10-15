begin;
create table private.worker_health(
 name text primary key,started_at timestamptz,finished_at timestamptz,last_success_at timestamptz,status text not null,jobs_processed integer not null default 0,error_category text,
 check(status in ('running','succeeded','failed'))
);
alter table private.worker_health enable row level security;
revoke all on private.worker_health from public,anon,authenticated;
grant all on private.worker_health to service_role;
create policy service_access on private.worker_health to service_role using(true) with check(true);
create function public.eligible_bulk_dispatch(p_limit integer default 2) returns table(tenant_id uuid,id uuid,actor_id uuid) language sql security invoker set search_path='' as $$
 select j.tenant_id,j.id,j.actor_id from public.listing_bulk_jobs j
 where (j.status='queued' or (j.status='processing' and (j.data->>'leaseUntil')::timestamptz<now()))
 and j.data->>'task' in ('validate','poll') and private.listing_writer(j.actor_id,j.tenant_id)
 order by j.updated_at,j.id limit greatest(1,least(p_limit,3))
$$;
revoke all on function public.eligible_bulk_dispatch(integer) from public,anon,authenticated;
grant execute on function public.eligible_bulk_dispatch(integer) to service_role;
create function public.record_dispatch_health(p_status text,p_processed integer,p_error text default null) returns void language sql security invoker set search_path='' as $$
 insert into private.worker_health(name,started_at,finished_at,last_success_at,status,jobs_processed,error_category)
 values('dispatcher',now(),case when p_status<>'running' then now() end,case when p_status='succeeded' then now() end,p_status,p_processed,left(p_error,80))
 on conflict(name) do update set started_at=case when p_status='running' then now() else private.worker_health.started_at end,finished_at=excluded.finished_at,
 last_success_at=coalesce(excluded.last_success_at,private.worker_health.last_success_at),status=excluded.status,jobs_processed=excluded.jobs_processed,error_category=excluded.error_category
$$;
revoke all on function public.record_dispatch_health(text,integer,text) from public,anon,authenticated;
grant execute on function public.record_dispatch_health(text,integer,text) to service_role;
commit;
