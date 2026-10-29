begin;
-- Signup-only PKCE verifiers are encrypted by the application. No browser access.
create table private.email_confirmation_flows (
 reference_hash text primary key check(reference_hash ~ '^[a-f0-9]{64}$'),
 email_hash text not null check(email_hash ~ '^[a-f0-9]{64}$'),
 capsule text not null check(length(capsule) between 1 and 8192),
 expires_at timestamptz not null default (clock_timestamp()+interval '1 hour')
);
create index email_confirmation_flows_expiry on private.email_confirmation_flows(expires_at);
alter table private.email_confirmation_flows enable row level security;
revoke all on private.email_confirmation_flows from public,anon,authenticated;
grant select,insert,delete on private.email_confirmation_flows to service_role;
create function public.r40_signup_confirmation(p_action text,p_hash text,p_capsule text default null,p_email_hash text default null) returns text
language plpgsql security invoker set search_path='' as $$
declare result text;
begin
 if p_hash is null or p_hash !~ '^[a-f0-9]{64}$' then raise exception 'Invalid confirmation reference'; end if;
 if p_action='store' then
  if not exists(select 1 from private.staging_access_policy where enabled)
   or not exists(select 1 from private.staging_allowed_emails where encode(sha256(convert_to(lower(email),'UTF8')),'hex')=p_email_hash)
   or p_capsule is null or length(p_capsule) not between 1 and 8192 then raise exception 'Private staging confirmation required'; end if;
  -- Serialize the small capped store to keep its size bound under concurrent signup.
  perform pg_advisory_xact_lock(74004001);
  delete from private.email_confirmation_flows where reference_hash in
   (select reference_hash from private.email_confirmation_flows where expires_at<=clock_timestamp() order by expires_at limit 100);
  if (select count(*) from private.email_confirmation_flows)>=10000 then raise exception 'Confirmation capacity reached'; end if;
  insert into private.email_confirmation_flows(reference_hash,email_hash,capsule) values(p_hash,p_email_hash,p_capsule);
  return null;
 elsif p_action='consume' then
  delete from private.email_confirmation_flows where reference_hash=p_hash and expires_at>clock_timestamp() returning capsule into result;
  return result;
 else raise exception 'Unknown confirmation operation'; end if;
end $$;
revoke all on function public.r40_signup_confirmation(text,text,text,text) from public,anon,authenticated;
grant execute on function public.r40_signup_confirmation(text,text,text,text) to service_role;
commit;
