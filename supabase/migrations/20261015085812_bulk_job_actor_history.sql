begin;
-- A historical job actor is an account identity, not a permanent workspace membership.
-- Current membership is still verified by listing_writer on every save/worker claim.
alter table public.listing_bulk_jobs drop constraint listing_bulk_jobs_tenant_id_actor_id_fkey;
alter table public.listing_bulk_jobs add constraint listing_bulk_job_actor_account_fkey foreign key(actor_id) references public.account_profiles(user_id);
create index listing_bulk_job_actor on public.listing_bulk_jobs(actor_id);
commit;
