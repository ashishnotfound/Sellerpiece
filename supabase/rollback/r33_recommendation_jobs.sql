-- Stop all R33 dispatch first; export job metadata outside the target database.
-- Existing immutable normalized decisions/receipts remain. No archive restore.
begin;
do $$begin
 if exists(select 1 from public.recommendation_jobs where state in ('queued','processing','retry_wait')) then
 raise exception 'Cancel/drain all recommendation jobs before rollback';end if;
end $$;
drop function private.recommendation_job_checkpoint(uuid,uuid,uuid,bigint,uuid,bigint,jsonb,jsonb);
drop function private.recommendation_job_heartbeat(uuid,uuid,uuid,bigint);
drop function private.recommendation_job_context(uuid,uuid,uuid,bigint);
drop function private.recommendation_job_fail(uuid,uuid,uuid,bigint,text);
drop function private.recommendation_job_owned(uuid,uuid,uuid,bigint);
drop function private.recommendation_job_claim(uuid);
drop function public.recommendation_job_submit(uuid,uuid,uuid,text[],text);
drop function public.recommendation_job_status(uuid,uuid,uuid);
drop function public.recommendation_job_cancel(uuid,uuid,uuid);
drop function public.recommendation_job_retry(uuid,uuid,uuid,uuid);
drop function public.recommendation_job_prune(uuid,uuid);
drop function public.recommendation_job_results(uuid,uuid,uuid,integer);
-- Present after the retained-receipt patch; IF EXISTS also supports the first slice.
drop function if exists private.recommendation_job_submit_current(uuid,uuid,uuid,text[],text);
drop function if exists private.recommendation_job_status_current(uuid,uuid,uuid);
drop function if exists private.recommendation_job_results_current(uuid,uuid,uuid,integer);
drop function if exists private.recommendation_job_digest(uuid,text[]);
drop function if exists private.recommendation_job_retained(uuid,uuid,uuid);
drop function private.recommendation_job_view(public.recommendation_jobs);
drop table public.recommendation_jobs;
drop function private.recommendation_job_guard();
drop table public.recommendation_job_policy;
revoke usage on schema private from sellerpiece_recommendation_worker;
-- The NOLOGIN capability role may be shared by another isolated lab namespace.
-- It retains no rights to the dropped objects; do not drop it globally here.
commit;
