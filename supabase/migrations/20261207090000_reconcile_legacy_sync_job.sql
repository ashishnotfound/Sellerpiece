begin;

-- Operator-only release of an independently reconciled, stopped legacy job.
-- The observed start timestamp is a compare-and-swap fence, not a lease.
create function public.reconcile_legacy_sync_job(
  p_tenant uuid, p_job uuid, p_started_at timestamptz, p_actor uuid,
  p_disposition text
) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  if p_started_at is null or p_disposition is distinct from 'confirmed_stopped_and_reconciled' then
    raise exception 'An observed start and stopped/reconciled operator attestation are required'
      using errcode = '22023';
  end if;
  if not private.listing_writer(p_actor, p_tenant) then
    raise exception 'Legacy reconciliation requires an approved tenant administrator'
      using errcode = '42501';
  end if;

  update public.sync_jobs as j
    set status = 'failed', finished_at = clock_timestamp(), error_code = 'legacy_sync_reconciled'
    where j.tenant_id = p_tenant and j.id = p_job
      and j.provider in ('sp', 'ads') and j.status = 'running'
      and j.started_at = p_started_at and j.checkpoint->>'version' is null
      and not exists (select 1 from private.amazon_read_runs r where r.id = j.id);
  if not found then return false; end if;

  insert into public.audit_logs (tenant_id, actor_id, action, entity)
    values (p_tenant, p_actor, 'legacy_sync_reconciled', p_job::text);
  return true;
end;
$$;

revoke all on function public.reconcile_legacy_sync_job(uuid, uuid, timestamptz, uuid, text)
  from public, anon, authenticated;
grant execute on function public.reconcile_legacy_sync_job(uuid, uuid, timestamptz, uuid, text)
  to service_role;

commit;
