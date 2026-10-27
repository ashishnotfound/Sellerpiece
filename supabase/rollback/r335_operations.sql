begin;
-- Remove operational summaries only; jobs, decisions and receipts remain current.
drop function public.recommendation_job_operations(uuid,uuid);
drop trigger recommendation_job_timing on public.recommendation_jobs;
drop function private.recommendation_job_timing();
drop index public.recommendation_job_registration_count;
alter table public.recommendation_jobs drop column first_claimed_at,drop column finished_at,drop column processing_ms;
commit;
