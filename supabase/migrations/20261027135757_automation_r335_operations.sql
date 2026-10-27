begin;
-- Aggregate operational timing only; no financial or authentication data.
alter table public.recommendation_jobs add column first_claimed_at timestamptz,
 add column finished_at timestamptz,
 add column processing_ms bigint not null default 0 check(processing_ms>=0);
create function private.recommendation_job_timing() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 new.first_claimed_at:=old.first_claimed_at;
 new.finished_at:=old.finished_at;
 new.processing_ms:=old.processing_ms;
 if new.state='processing' and new.first_claimed_at is null then new.first_claimed_at:=clock_timestamp();end if;
 if old.state='processing' and (new.state<>'processing' or new.fence<>old.fence) then
  new.processing_ms:=old.processing_ms+greatest(0,extract(epoch from (least(clock_timestamp(),old.lease_until)-old.last_claimed))*1000)::bigint;
 end if;
 if new.state in ('completed','failed','cancelled') and old.state not in ('completed','failed','cancelled') then new.finished_at:=clock_timestamp();end if;
 return new;
end $$;
create trigger recommendation_job_timing before update on public.recommendation_jobs for each row execute function private.recommendation_job_timing();
revoke all on function private.recommendation_job_timing() from public,anon,authenticated;
create index recommendation_job_registration_count on public.automation_v3_receipts(tenant_id) where intent_hash like 'r33:submission:%';
create function public.recommendation_job_operations(p_tenant uuid,p_actor uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;policy public.recommendation_job_policy;at_time timestamptz:=clock_timestamp();archived bigint;
begin
 perform private.automation_v3_authorize(p_tenant,p_actor,false);
 select * into strict policy from public.recommendation_job_policy;
 select count(*) into archived from public.automation_v3_receipts where tenant_id=p_tenant and intent_hash like 'r33:submission:%';
 select jsonb_build_object(
 'queued',count(*) filter(where state='queued'),
 'processing',count(*) filter(where state='processing'),
 'retryWait',count(*) filter(where state='retry_wait'),
 'failed',count(*) filter(where state='failed'),
 'cancelled',count(*) filter(where state='cancelled'),
 'completed',count(*) filter(where state='completed'),
 'eligible',count(*) filter(where state in ('queued','retry_wait') and next_attempt<=at_time),
 'activeLeases',count(*) filter(where state='processing' and lease_until>at_time),
 'expiredLeases',count(*) filter(where state='processing' and lease_until<=at_time),
 'oldestEligibleAgeMs',coalesce(max(greatest(0,extract(epoch from (at_time-created_at))*1000)) filter(where state in ('queued','retry_wait') and next_attempt<=at_time),0),
 'queueWaitMaxMs',coalesce(max(greatest(0,extract(epoch from (coalesce(first_claimed_at,finished_at,at_time)-created_at))*1000)),0),
 'processingMs',coalesce(sum(processing_ms),0),
 'totalAttempts',coalesce(sum(attempts),0),'totalFailures',coalesce(sum(failures),0),
 'exhausted',count(*) filter(where state='failed' and last_failure='retry_exhausted'),
 'nextRetryInMs',coalesce(min(greatest(0,extract(epoch from (next_attempt-at_time))*1000)) filter(where state='retry_wait'),0),
 'hotRows',count(*),'archivedRegistrations',archived,
 'queueCapacityReached',count(*) filter(where state in ('queued','processing','retry_wait'))>=policy.max_queued,
 'historyCapacityReached',count(*)>=policy.max_history,'archiveCapacityReached',archived>=policy.max_archive,
 'failureCategories',jsonb_build_object(
 'transient',count(*) filter(where last_failure='transient'),'contention',count(*) filter(where last_failure='contention'),
 'interrupted',count(*) filter(where last_failure='interrupted'),'invalid_inputs',count(*) filter(where last_failure='invalid_inputs'),
 'unauthorized',count(*) filter(where last_failure='unauthorized'),'stopped',count(*) filter(where last_failure='stopped'),
 'retry_exhausted',count(*) filter(where last_failure='retry_exhausted')))
 into result from public.recommendation_jobs where tenant_id=p_tenant;
 return result;
end $$;
revoke all on function public.recommendation_job_operations(uuid,uuid) from public,anon,authenticated;
grant execute on function public.recommendation_job_operations(uuid,uuid) to service_role;
commit;
