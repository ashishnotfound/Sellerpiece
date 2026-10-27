begin;
-- Dedicated capability role. No login or table access is granted by this migration.
do $$begin if not exists(select 1 from pg_roles where rolname='sellerpiece_recommendation_worker') then create role sellerpiece_recommendation_worker nologin;end if;end$$;
create table public.recommendation_job_policy (
 singleton boolean primary key default true check(singleton),
 chunk_size integer not null default 25 check(chunk_size between 1 and 25),
 max_active integer not null default 4 check(max_active between 1 and 4),
 max_queued integer not null default 20 check(max_queued between 1 and 20),
 max_failures integer not null default 5 check(max_failures between 1 and 5),
 lease_seconds integer not null default 60 check(lease_seconds between 5 and 120),
 backoff_seconds integer not null default 2 check(backoff_seconds between 1 and 60),
 max_history integer not null default 1000 check(max_history between 20 and 1000)
);
insert into public.recommendation_job_policy(singleton) values(true);
create table public.recommendation_jobs (
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 logical_id uuid, retry_of uuid,
 id uuid not null default gen_random_uuid(), idempotency_key uuid not null,
 actor_id uuid not null references auth.users(id),
 semantics text not null check(semantics='independent_batches'),
 selection jsonb not null check(jsonb_typeof(selection)='array' and jsonb_array_length(selection) between 1 and 7500 and octet_length(selection::text)<=2097152),
 binding jsonb not null, config_version bigint not null check(config_version>=0),
 state text not null default 'queued' check(state in ('queued','processing','retry_wait','completed','failed','cancelled')),
 recommended integer not null default 0 check(recommended>=0), held integer not null default 0 check(held>=0),
 processed integer not null default 0 check(processed>=0 and processed<=jsonb_array_length(selection)),
 fence bigint not null default 0 check(fence>=0), owner uuid, lease_until timestamptz,
 attempts integer not null default 0 check(attempts>=0), failures integer not null default 0 check(failures>=0),
 last_failure text check(last_failure in ('transient','contention','interrupted','invalid_inputs','unauthorized','stopped','retry_exhausted')),
 next_attempt timestamptz not null default clock_timestamp(), last_claimed timestamptz,
 batch_event uuid not null default gen_random_uuid(), last_event uuid, checkpoint_events uuid[] not null default '{}' check(cardinality(checkpoint_events)<=7500 and cardinality(checkpoint_events)<=processed),
 created_at timestamptz not null default clock_timestamp(), updated_at timestamptz not null default clock_timestamp(),
 primary key(tenant_id,id),unique(tenant_id,idempotency_key),
 check((state='processing')=(owner is not null and lease_until is not null)),
 check(processed=recommended+held),
 check(state<>'completed' or processed=jsonb_array_length(selection))
);
create unique index recommendation_jobs_single_retry on public.recommendation_jobs(tenant_id,retry_of) where retry_of is not null;
create index recommendation_jobs_schedule on public.recommendation_jobs(next_attempt,last_claimed,created_at) where state in ('queued','retry_wait','processing');
create index recommendation_jobs_tenant_history on public.recommendation_jobs(tenant_id,created_at desc,id);
alter table public.recommendation_jobs enable row level security;
alter table public.recommendation_job_policy enable row level security;
revoke all on public.recommendation_jobs,public.recommendation_job_policy from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.recommendation_jobs to service_role;
grant select,update on public.recommendation_job_policy to service_role;

create function private.recommendation_job_view(j public.recommendation_jobs) returns jsonb language sql stable security invoker set search_path='' set timezone='UTC' as $$
 select jsonb_build_object('id',j.id,'logicalId',coalesce(j.logical_id,j.id),'retryOf',j.retry_of,'state',j.state,'semantics',j.semantics,'total',jsonb_array_length(j.selection),'processed',j.processed,'recommended',j.recommended,'held',j.held,'attempts',j.attempts,'failures',j.failures,'failure',j.last_failure,'createdAt',j.created_at,'updatedAt',j.updated_at,'receipt',case when j.state='completed' then j.id else null end,'lastEvent',j.last_event,'checkpointCount',cardinality(j.checkpoint_events))
$$;
create function public.recommendation_job_submit(p_tenant uuid,p_actor uuid,p_key uuid,p_products text[],p_semantics text) returns jsonb language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare j public.recommendation_jobs; h public.automation_v3_control; selected jsonb; binding jsonb; policy public.recommendation_job_policy;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 if p_key is null or p_semantics is distinct from 'independent_batches' or p_products is null or cardinality(p_products) not between 1 and 7500 or cardinality(p_products)<>(select count(distinct x) from unnest(p_products) x) or exists(select 1 from unnest(p_products) x where x is null or length(x) not between 1 and 200) then raise exception 'Invalid job selection or semantics';end if;
 select * into j from public.recommendation_jobs where tenant_id=p_tenant and idempotency_key=p_key;
 if found then
 if j.actor_id<>p_actor or (select jsonb_agg(x order by x) from unnest(p_products) x) is distinct from (select jsonb_agg(x->>'productId' order by x->>'productId') from jsonb_array_elements(j.selection) x) then raise exception 'Job idempotency intent changed';end if;
 return private.recommendation_job_view(j);end if;
 select * into strict h from public.automation_v3_control where tenant_id=p_tenant and active for update;
 if coalesce((h.config->'repricer'->>'emergencyStop')::boolean,true) then raise exception 'Emergency stop active';end if;
 select * into strict policy from public.recommendation_job_policy;
 if (select count(*) from public.recommendation_jobs where tenant_id=p_tenant and state in ('queued','processing','retry_wait'))>=policy.max_queued then raise exception 'Job queue capacity exceeded';end if;
 if (select count(*) from public.recommendation_jobs where tenant_id=p_tenant)>=policy.max_history then raise exception 'Job history capacity exceeded';end if;
 if (select count(*) from public.recommendation_jobs where tenant_id=p_tenant and created_at>clock_timestamp()-interval '1 minute')>=10 then raise exception 'Job submission rate capacity exceeded';end if;
 select jsonb_agg(jsonb_build_object('productId',p.id,'version',v.version) order by p.id) into selected from public.products p join public.automation_v3_listings v on v.tenant_id=p.tenant_id and v.product_id=p.id where p.tenant_id=p_tenant and p.id=any(p_products);
 if jsonb_array_length(selected) is distinct from cardinality(p_products) then raise exception 'Listing unavailable';end if;
 if (select count(distinct (marketplace,currency)) from public.products where tenant_id=p_tenant and id=any(p_products))<>1 then raise exception 'Mixed marketplace or currency unavailable';end if;
 select jsonb_build_object('sellerId',c.seller_id,'accountRevision',c.updated_at,'marketplace',p.marketplace,'currency',p.currency) into binding from private.credentials c cross join public.products p where c.tenant_id=p_tenant and c.provider='sp' and c.seller_id is not null and p.tenant_id=p_tenant and p.id=p_products[1] and c.marketplace=p.marketplace;
 if binding is null then raise exception 'Account binding unavailable';end if;
 insert into public.recommendation_jobs(tenant_id,idempotency_key,actor_id,semantics,selection,binding,config_version) values(p_tenant,p_key,p_actor,p_semantics,selected,binding,h.config_version) returning * into j;
 insert into public.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'recommendation_job_queued',j.id::text);
 return private.recommendation_job_view(j);
end $$;
create function public.recommendation_job_status(p_tenant uuid,p_actor uuid,p_id uuid default null) returns jsonb language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare j public.recommendation_jobs;result jsonb;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,false);
 if p_id is not null then
 select * into j from public.recommendation_jobs where tenant_id=p_tenant and id=p_id;
 if not found then raise exception 'Job unavailable';end if;
 return private.recommendation_job_view(j);end if;
 select coalesce(jsonb_agg(private.recommendation_job_view(r) order by r.created_at desc),'[]') into result from (select * from public.recommendation_jobs where tenant_id=p_tenant order by (state in ('queued','processing','retry_wait')) desc,created_at desc,id limit 20) r;
 return result;
end $$;
create function public.recommendation_job_cancel(p_tenant uuid,p_actor uuid,p_id uuid) returns jsonb language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare j public.recommendation_jobs;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 select * into j from public.recommendation_jobs where tenant_id=p_tenant and id=p_id for update;
 if not found then raise exception 'Job unavailable';end if;
 if j.state in ('queued','processing','retry_wait') then
 update public.recommendation_jobs set state='cancelled',fence=fence+1,owner=null,lease_until=null,updated_at=clock_timestamp() where tenant_id=p_tenant and id=p_id returning * into j;
 insert into public.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'recommendation_job_cancelled',p_id::text);end if;
 return private.recommendation_job_view(j);
end $$;
revoke all on function private.recommendation_job_view(public.recommendation_jobs),public.recommendation_job_submit(uuid,uuid,uuid,text[],text),public.recommendation_job_status(uuid,uuid,uuid),public.recommendation_job_cancel(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function private.recommendation_job_view(public.recommendation_jobs),public.recommendation_job_submit(uuid,uuid,uuid,text[],text),public.recommendation_job_status(uuid,uuid,uuid),public.recommendation_job_cancel(uuid,uuid,uuid) to service_role;
-- Private worker capabilities. Definer is intentional: worker has no direct
-- table/credential rights. Each wrapper derives actor/scope from the stored job.
alter table public.recommendation_jobs add column last_owner uuid, add column last_checkpoint_hash text;
create function private.recommendation_job_claim(p_owner uuid) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare j public.recommendation_jobs; policy public.recommendation_job_policy; n integer;
begin
 if p_owner is null then raise exception 'Invalid worker identity';end if;
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:r33:scheduler',0));
 select * into strict policy from public.recommendation_job_policy;
 if (select count(*) from public.recommendation_jobs where state='processing' and lease_until>clock_timestamp())>=policy.max_active then return null;end if;
 for n in 1..20 loop
 select * into j from public.recommendation_jobs q where
 ((q.state in ('queued','retry_wait') and q.next_attempt<=clock_timestamp()) or (q.state='processing' and q.lease_until<=clock_timestamp()))
 and not exists(select 1 from public.recommendation_jobs a where a.tenant_id=q.tenant_id and a.state='processing' and a.lease_until>clock_timestamp())
 order by (select max(turn.last_claimed) from public.recommendation_jobs turn where turn.tenant_id=q.tenant_id) nulls first,q.last_claimed nulls first,q.created_at,q.id limit 1;
 if not found then return null;end if;
 -- Same tenant-before-job lock ordering as cancel, stop and commit.
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||j.tenant_id,0));
 select * into strict j from public.recommendation_jobs where tenant_id=j.tenant_id and id=j.id for update;
 if j.state not in ('queued','retry_wait','processing') then continue;end if;
 if (j.state='processing' and j.lease_until>clock_timestamp()) or (j.state in ('queued','retry_wait') and j.next_attempt>clock_timestamp()) or exists(select 1 from public.recommendation_jobs a where a.tenant_id=j.tenant_id and a.id<>j.id and a.state='processing' and a.lease_until>clock_timestamp()) then continue;end if;
 if j.state='processing' then j.failures:=j.failures+1;end if;
 if j.failures>=policy.max_failures then
 update public.recommendation_jobs set state='failed',failures=j.failures,last_failure='retry_exhausted',owner=null,lease_until=null,fence=fence+1,updated_at=clock_timestamp() where tenant_id=j.tenant_id and id=j.id;continue;end if;
 update public.recommendation_jobs set state='processing',owner=p_owner,lease_until=clock_timestamp()+make_interval(secs=>policy.lease_seconds),fence=fence+1,attempts=attempts+1,failures=j.failures,last_failure=case when j.state='processing' then 'interrupted' else last_failure end,last_claimed=clock_timestamp(),updated_at=clock_timestamp() where tenant_id=j.tenant_id and id=j.id returning * into j;
 return jsonb_build_object('id',j.id,'tenant',j.tenant_id,'fence',j.fence,'owner',j.owner);
 end loop;return null;
end $$;

create function private.recommendation_job_owned(p_tenant uuid,p_id uuid,p_owner uuid,p_fence bigint) returns public.recommendation_jobs language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare j public.recommendation_jobs;h public.automation_v3_control;
begin
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 select * into j from public.recommendation_jobs where tenant_id=p_tenant and id=p_id for update;
 if not found or j.state<>'processing' or j.owner is distinct from p_owner or j.fence is distinct from p_fence or j.lease_until<=clock_timestamp() then raise exception 'Worker lease fenced';end if;
 perform private.automation_v3_authorize(j.tenant_id,j.actor_id,true);
 select * into strict h from public.automation_v3_control where tenant_id=p_tenant and active for update;
 if coalesce((h.config->'repricer'->>'emergencyStop')::boolean,true) then raise exception 'Emergency stop active';end if;
 if h.config_version<>j.config_version then raise exception 'Job inputs changed';end if;
 if coalesce(h.config->'repricer'->>'mode','') not in ('Recommendations','Manual approval') then raise exception 'Job mode unavailable';end if;
 if not exists(select 1 from private.credentials c where c.tenant_id=p_tenant and c.provider='sp' and c.seller_id=j.binding->>'sellerId' and c.updated_at=(j.binding->>'accountRevision')::timestamptz and c.marketplace=j.binding->>'marketplace') then raise exception 'Job account binding changed';end if;
 return j;
end $$;
create function private.recommendation_job_context(p_tenant uuid,p_id uuid,p_owner uuid,p_fence bigint) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare j public.recommendation_jobs; batch jsonb; ids text[]; result jsonb; at_time timestamptz:=clock_timestamp();
begin
 j:=private.recommendation_job_owned(p_tenant,p_id,p_owner,p_fence);
 select jsonb_agg(x order by ordinal),array_agg(x->>'productId' order by ordinal) into batch,ids from jsonb_array_elements(j.selection) with ordinality a(x,ordinal) where ordinal>j.processed and ordinal<=j.processed+(select chunk_size from public.recommendation_job_policy);
 result:=public.automation_v3_decision_context(j.tenant_id,j.actor_id,ids,at_time);
 if result->'listingVersions' is distinct from batch then raise exception 'Job listing inputs changed';end if;
 return jsonb_build_object('context',result,'eventId',j.batch_event,'actor',j.actor_id,'now',at_time);
end $$;
create function private.recommendation_job_heartbeat(p_tenant uuid,p_id uuid,p_owner uuid,p_fence bigint) returns boolean language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare j public.recommendation_jobs;
begin
 j:=private.recommendation_job_owned(p_tenant,p_id,p_owner,p_fence);
 update public.recommendation_jobs set lease_until=clock_timestamp()+make_interval(secs=>(select lease_seconds from public.recommendation_job_policy)),updated_at=clock_timestamp() where tenant_id=p_tenant and id=p_id;
 return true;
end $$;
create function private.recommendation_job_checkpoint(p_tenant uuid,p_id uuid,p_owner uuid,p_fence bigint,p_event uuid,p_generation bigint,p_versions jsonb,p_changes jsonb) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare j public.recommendation_jobs;batch jsonb;ids jsonb;intent jsonb;receipt jsonb;size integer;
begin
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 select * into j from public.recommendation_jobs where tenant_id=p_tenant and id=p_id for update;
 if found and j.fence=p_fence and j.last_event=p_event and j.last_owner=p_owner then
 if j.last_checkpoint_hash is distinct from encode(sha256(convert_to(jsonb_build_array(p_generation,p_versions,p_changes)::text,'UTF8')),'hex') then raise exception 'Checkpoint replay intent changed';end if;
 return private.recommendation_job_view(j);end if;
 j:=private.recommendation_job_owned(p_tenant,p_id,p_owner,p_fence);
 if j.batch_event is distinct from p_event then raise exception 'Job checkpoint identity changed';end if;
 select jsonb_agg(x order by ordinal),jsonb_agg(x->>'productId' order by ordinal) into batch,ids from jsonb_array_elements(j.selection) with ordinality a(x,ordinal) where ordinal>j.processed and ordinal<=j.processed+(select chunk_size from public.recommendation_job_policy);
 size:=jsonb_array_length(batch);
 if p_versions is distinct from batch then raise exception 'Job checkpoint selection changed';end if;
 if p_changes is null or jsonb_typeof(p_changes)<>'array' or jsonb_array_length(p_changes)<>size*2 then raise exception 'Invalid recommendation changes';end if;
 if exists(select 1 from jsonb_array_elements(p_changes) x where coalesce(x->>'kind','') not in ('proposals','executions') or (x->>'expectedVersion')::bigint is distinct from 0 or x ? 'deleted' or x->'data'->>'module' is distinct from 'repricer' or coalesce(x->'data'->>'status','') not in ('Recommended','Rejected') or not coalesce(ids ? (x->'data'->>'entityId'),false) or coalesce(case when x->>'kind'='proposals' then x->'data'->>'field' else x->'data'->>'action' end,'')<>'price') then raise exception 'Invalid recommendation capability';end if;
 if (select count(distinct x->'data'->>'entityId') from jsonb_array_elements(p_changes) x where x->>'kind'='proposals')<>size or (select count(*) from jsonb_array_elements(p_changes) x where x->>'kind'='proposals')<>size then raise exception 'Invalid recommendation coverage';end if;
 intent:=jsonb_build_object('job',j.id,'checkpoint',j.processed,'action',jsonb_build_object('type','run','module','repricer','productIds',ids),'generation',p_generation,'configVersion',j.config_version,'listingVersions',p_versions);
 receipt:=public.automation_v3_decision_commit(j.tenant_id,j.actor_id,p_event,intent,p_generation,j.config_version,p_versions,p_changes,null);
 if j.lease_until<=clock_timestamp() then raise exception 'Worker lease fenced';end if;
 -- Decisions/receipt and progress commit or roll back together.
 update public.recommendation_jobs set recommended=recommended+(select count(*) from jsonb_array_elements(p_changes) x where x->>'kind'='proposals' and x->'data'->>'status'='Recommended'),held=held+(select count(*) from jsonb_array_elements(p_changes) x where x->>'kind'='proposals' and x->'data'->>'status'='Rejected'),processed=processed+size,state=case when processed+size=jsonb_array_length(selection) then 'completed' else 'queued' end,checkpoint_events=array_append(checkpoint_events,p_event),last_event=p_event,last_owner=p_owner,last_checkpoint_hash=encode(sha256(convert_to(jsonb_build_array(p_generation,p_versions,p_changes)::text,'UTF8')),'hex'),batch_event=gen_random_uuid(),owner=null,lease_until=null,next_attempt=clock_timestamp(),updated_at=clock_timestamp() where tenant_id=p_tenant and id=p_id returning * into j;
 insert into public.audit_logs(tenant_id,actor_id,action,entity) values(j.tenant_id,j.actor_id,'recommendation_job_checkpoint',j.id::text);
 return private.recommendation_job_view(j);
end $$;
create function private.recommendation_job_fail(p_tenant uuid,p_id uuid,p_owner uuid,p_fence bigint,p_failure text) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare j public.recommendation_jobs;policy public.recommendation_job_policy;retry boolean;
begin
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 select * into j from public.recommendation_jobs where tenant_id=p_tenant and id=p_id for update;
 if not found or j.state<>'processing' or j.owner is distinct from p_owner or j.fence is distinct from p_fence or j.lease_until<=clock_timestamp() then raise exception 'Worker lease fenced';end if;
 if p_failure is null or p_failure not in ('transient','contention','interrupted','invalid_inputs','unauthorized','stopped') then raise exception 'Invalid failure classification';end if;
 select * into strict policy from public.recommendation_job_policy;
 retry:=p_failure in ('transient','contention','interrupted') and j.failures+1<policy.max_failures;
 update public.recommendation_jobs set state=case when retry then 'retry_wait' else 'failed' end,failures=failures+1,last_failure=case when not retry and p_failure in ('transient','contention','interrupted') then 'retry_exhausted' else p_failure end,owner=null,lease_until=null,fence=fence+1,next_attempt=clock_timestamp()+make_interval(secs=>least(300,policy.backoff_seconds*power(2,least(j.failures,8)))::int),updated_at=clock_timestamp() where tenant_id=p_tenant and id=p_id returning * into j;
 return private.recommendation_job_view(j);
end $$;
revoke all on function private.recommendation_job_owned(uuid,uuid,uuid,bigint),private.recommendation_job_claim(uuid),private.recommendation_job_context(uuid,uuid,uuid,bigint),private.recommendation_job_heartbeat(uuid,uuid,uuid,bigint),private.recommendation_job_checkpoint(uuid,uuid,uuid,bigint,uuid,bigint,jsonb,jsonb),private.recommendation_job_fail(uuid,uuid,uuid,bigint,text) from public,anon,authenticated,service_role;
grant usage on schema private to sellerpiece_recommendation_worker;
grant execute on function private.recommendation_job_claim(uuid),private.recommendation_job_context(uuid,uuid,uuid,bigint),private.recommendation_job_heartbeat(uuid,uuid,uuid,bigint),private.recommendation_job_checkpoint(uuid,uuid,uuid,bigint,uuid,bigint,jsonb,jsonb),private.recommendation_job_fail(uuid,uuid,uuid,bigint,text) to sellerpiece_recommendation_worker;

create function public.recommendation_job_retry(p_tenant uuid,p_actor uuid,p_id uuid,p_key uuid) returns jsonb language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare j public.recommendation_jobs;child public.recommendation_jobs;ids text[];result jsonb;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 select * into j from public.recommendation_jobs where tenant_id=p_tenant and id=p_id for update;
 if not found or j.state<>'failed' then raise exception 'Failed job unavailable';end if;
 select * into child from public.recommendation_jobs where tenant_id=p_tenant and retry_of=p_id;
 if found then
 if child.idempotency_key is distinct from p_key or child.actor_id<>p_actor then raise exception 'Retry intent changed';end if;
 return private.recommendation_job_view(child);end if;
 if exists(select 1 from public.recommendation_jobs where tenant_id=p_tenant and idempotency_key=p_key) then raise exception 'Retry intent changed';end if;
 select array_agg(x->>'productId' order by ordinal) into ids from jsonb_array_elements(j.selection) with ordinality a(x,ordinal) where ordinal>j.processed;
 if ids is null then raise exception 'No unfinished job selection';end if;
 result:=public.recommendation_job_submit(p_tenant,p_actor,p_key,ids,'independent_batches');
 update public.recommendation_jobs set retry_of=p_id,logical_id=coalesce(j.logical_id,j.id) where tenant_id=p_tenant and id=(result->>'id')::uuid returning * into child;
 return private.recommendation_job_view(child);
end $$;
create function public.recommendation_job_prune(p_tenant uuid,p_actor uuid) returns integer language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare n integer;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 delete from public.recommendation_jobs where tenant_id=p_tenant and id in(select id from public.recommendation_jobs where tenant_id=p_tenant and state in ('completed','cancelled','failed') and updated_at<clock_timestamp()-interval '30 days' order by updated_at limit 100);
 get diagnostics n=row_count;return n;
end $$;
revoke all on function public.recommendation_job_retry(uuid,uuid,uuid,uuid),public.recommendation_job_prune(uuid,uuid) from public,anon,authenticated;
grant execute on function public.recommendation_job_retry(uuid,uuid,uuid,uuid),public.recommendation_job_prune(uuid,uuid) to service_role;

create function private.recommendation_job_guard() returns trigger language plpgsql security invoker set search_path='' set timezone='UTC' as $$
begin
 if tg_op='DELETE' then
 if pg_trigger_depth()>1 then return old;end if;
 if old.state not in ('completed','failed','cancelled') or old.updated_at>=clock_timestamp()-interval '30 days' then raise exception 'Job retention fence';end if;
 return old;end if;
 if (new.tenant_id,new.id,new.idempotency_key,new.actor_id,new.selection,new.binding,new.config_version,new.semantics) is distinct from (old.tenant_id,old.id,old.idempotency_key,old.actor_id,old.selection,old.binding,old.config_version,old.semantics) then raise exception 'Immutable job identity';end if;
 if new.fence<old.fence or new.processed<old.processed or new.attempts<old.attempts or new.failures<old.failures then raise exception 'Invalid job progress transition';end if;
 if new.state<>old.state and not ((old.state='queued' and new.state in ('processing','cancelled')) or (old.state='retry_wait' and new.state in ('processing','cancelled','failed')) or (old.state='processing' and new.state in ('queued','retry_wait','completed','failed','cancelled'))) then raise exception 'Invalid job state transition';end if;
 return new;
end $$;
create trigger recommendation_job_guard before update or delete on public.recommendation_jobs for each row execute function private.recommendation_job_guard();
revoke all on function private.recommendation_job_guard() from public,anon,authenticated;

create function public.recommendation_job_results(p_tenant uuid,p_actor uuid,p_id uuid,p_checkpoint integer default 0) returns jsonb language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare j public.recommendation_jobs;receipt jsonb;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,false);
 select * into j from public.recommendation_jobs where tenant_id=p_tenant and id=p_id;
 if not found then raise exception 'Job unavailable';end if;
 if p_checkpoint is null or p_checkpoint<0 or p_checkpoint>=cardinality(j.checkpoint_events) then raise exception 'Checkpoint unavailable';end if;
 select response into strict receipt from public.automation_v3_receipts where tenant_id=p_tenant and id=j.checkpoint_events[p_checkpoint+1];
 return jsonb_build_object('id',j.id,'checkpoint',p_checkpoint,'totalCheckpoints',cardinality(j.checkpoint_events),'receipt',receipt);
end $$;
revoke all on function public.recommendation_job_results(uuid,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.recommendation_job_results(uuid,uuid,uuid,integer) to service_role;
commit;
