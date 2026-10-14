begin;
-- Registration is public. Email ownership, active sessions and tenant membership
-- remain independently enforced; user metadata never grants these privileges.
alter table public.account_profiles alter column approval set default 'approved';
update public.account_profiles set approval='approved',updated_at=now() where approval='pending';
create or replace function private.active_seller_session() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id
 where s.user_id=(select auth.uid()) and u.email_confirmed_at is not null
 and s.id=case when (select auth.jwt()->>'session_id') ~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$' then (select auth.jwt()->>'session_id')::uuid else null end)
$$;
revoke all on function private.active_seller_session() from public,anon;
grant execute on function private.active_seller_session() to authenticated;
commit;
