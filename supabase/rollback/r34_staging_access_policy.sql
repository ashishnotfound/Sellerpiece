begin;
-- Dedicated development rollback only; restore before R34 provisioning rollback.
create or replace function private.on_seller_signup() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform private.bootstrap_seller(new.id,coalesce(to_jsonb(new)->'raw_user_meta_data'->>'full_name','Seller'));
 return new;
end $$;
revoke all on function private.on_seller_signup() from public,anon,authenticated,service_role;
create or replace function private.active_seller_session() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id
 where s.user_id=(select auth.uid()) and u.email_confirmed_at is not null
 and s.id=case when (select auth.jwt()->>'session_id') ~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$' then (select auth.jwt()->>'session_id')::uuid else null end)
$$;
revoke all on function private.active_seller_session() from public,anon;
grant execute on function private.active_seller_session() to authenticated;
drop table private.staging_allowed_emails,private.staging_access_policy;
commit;
