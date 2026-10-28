begin;
-- Dormant by default. Enabled only on the explicitly authorized staging lab.
create table private.staging_access_policy(singleton boolean primary key default true check(singleton),enabled boolean not null default false);
insert into private.staging_access_policy(singleton) values(true);
create table private.staging_allowed_emails(email text primary key check(email=lower(trim(email)) and length(email) between 3 and 254));
alter table private.staging_access_policy enable row level security;
alter table private.staging_allowed_emails enable row level security;
revoke all on private.staging_access_policy,private.staging_allowed_emails from public,anon,authenticated;
grant select,insert,update,delete on private.staging_access_policy,private.staging_allowed_emails to service_role;
-- Existing Auth trigger privilege only. NEW is supplied by managed Auth; editable
-- user metadata cannot grant approval, membership or private staging admission.
create or replace function private.on_seller_signup() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from private.staging_access_policy where enabled)
 and not exists(select 1 from private.staging_allowed_emails where email=lower(new.email)) then
  raise exception 'Private staging signup is restricted';
 end if;
 perform private.bootstrap_seller(new.id,coalesce(to_jsonb(new)->'raw_user_meta_data'->>'full_name','Seller'));
 return new;
end $$;
revoke all on function private.on_seller_signup() from public,anon,authenticated,service_role;
-- Immediate admission revocation applies to direct PostgREST/RLS reads too,
-- including already-issued JWTs and Auth email changes after initial signup.
create or replace function private.active_seller_session() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id
 where s.user_id=(select auth.uid()) and u.email_confirmed_at is not null
 and (not exists(select 1 from private.staging_access_policy where enabled)
      or exists(select 1 from private.staging_allowed_emails where email=lower(u.email)))
 and s.id=case when (select auth.jwt()->>'session_id') ~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$' then (select auth.jwt()->>'session_id')::uuid else null end)
$$;
revoke all on function private.active_seller_session() from public,anon;
grant execute on function private.active_seller_session() to authenticated;
commit;
