begin;
-- Keep audit history meaningful while permitting supported Auth account deletion.
alter table public.audit_logs drop constraint audit_logs_actor_id_fkey;
alter table public.audit_logs add constraint audit_logs_actor_id_fkey foreign key(actor_id) references auth.users(id) on delete set null;
alter table public.report_exports alter column actor_id drop not null;
alter table public.report_exports drop constraint report_exports_actor_id_fkey;
alter table public.report_exports add constraint report_exports_actor_id_fkey foreign key(actor_id) references auth.users(id) on delete set null;
alter table private.oauth_states drop constraint oauth_states_user_id_fkey;
alter table private.oauth_states add constraint oauth_states_user_id_fkey foreign key(user_id) references auth.users(id) on delete cascade;
create or replace function private.active_seller_session() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.sessions s where s.user_id=(select auth.uid()) and s.id=case when (select auth.jwt()->>'session_id') ~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$' then (select auth.jwt()->>'session_id')::uuid else null end)
$$;
commit;
