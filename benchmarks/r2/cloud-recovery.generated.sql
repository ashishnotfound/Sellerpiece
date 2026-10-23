begin;
create or replace function sellerpiece_r2_lab.accept_batch(p_origin text,p_tenant uuid,p_events jsonb) returns int
language plpgsql security invoker set search_path='' as $$
declare inserted int;
begin
 if p_origin is distinct from 'sellerpiece-core-r2-test' or p_tenant is distinct from '11111111-1111-4111-8111-111111111111'::uuid then raise exception 'Unauthorized synthetic envelope';end if;
 if jsonb_typeof(p_events) is distinct from 'array' or jsonb_array_length(p_events)>100 or octet_length(p_events::text)>1048576 then raise exception 'Batch exceeds 100 events or 1 MiB';end if;
 if exists(select 1 from jsonb_array_elements(p_events) x where jsonb_typeof(x) is distinct from 'object' or coalesce(length(x->>'id'),0) not between 1 and 200) then raise exception 'Invalid event';end if;
 if (select count(*)<>count(distinct x->>'id') from jsonb_array_elements(p_events) x) then raise exception 'Duplicate event IDs within batch';end if;
 -- A unique-key conflict locks its current row before checking payload equality.
 insert into sellerpiece_r2_lab.inbox as target(origin,tenant_id,event_key,payload)
 select p_origin,p_tenant,x->>'id',x from jsonb_array_elements(p_events) x
 on conflict(origin,tenant_id,event_key) do update set payload=target.payload
 where target.payload is distinct from excluded.payload;
 if found then
  if exists(select 1 from sellerpiece_r2_lab.inbox i join jsonb_array_elements(p_events) x on i.event_key=x->>'id' where i.origin=p_origin and i.tenant_id=p_tenant and i.payload is distinct from x) then raise exception 'Idempotency payload conflict';end if;
 end if;
 get diagnostics inserted=row_count;
 return inserted;
end $$;
-- Synthetic-only outbox/inbox experiment. No dispatcher or marketplace executor.
create table sellerpiece_r2_lab.outbox(
 tenant_id uuid not null,destination text not null check(destination in ('repricer-lab','history-lab')),event_key text not null,
 payload jsonb not null,status text not null default 'pending' check(status in ('pending','leased','sent','dead')),
 attempts int not null default 0 check(attempts between 0 and 5),available_at timestamptz not null default now(),
 lease_token uuid,lease_until timestamptz,primary key(tenant_id,destination,event_key)
);
create index r2_outbox_available on sellerpiece_r2_lab.outbox(status,available_at,lease_until);
create function sellerpiece_r2_lab.enqueue(p_tenant uuid,p_destination text,p_key text,p_payload jsonb) returns void
language plpgsql security invoker set search_path='' as $$
begin
 if p_tenant<>'11111111-1111-4111-8111-111111111111'::uuid or length(p_key) not between 1 and 200 or octet_length(p_payload::text)>1048576 then raise exception 'Invalid synthetic event';end if;
 insert into sellerpiece_r2_lab.outbox as target(tenant_id,destination,event_key,payload)
 values(p_tenant,p_destination,p_key,p_payload) on conflict(tenant_id,destination,event_key) do update set payload=target.payload;
 if exists(select 1 from sellerpiece_r2_lab.outbox where tenant_id=p_tenant and destination=p_destination and event_key=p_key and payload is distinct from p_payload) then raise exception 'Idempotency payload conflict';end if;
end $$;
create function sellerpiece_r2_lab.claim_delivery(p_limit int) returns setof sellerpiece_r2_lab.outbox
language plpgsql security invoker set search_path='' as $$
begin
 if p_limit is null or p_limit not between 1 and 100 then raise exception 'Claim limit must be 1..100';end if;
 update sellerpiece_r2_lab.outbox set status='dead',lease_token=null,lease_until=null where attempts=5 and status='leased' and lease_until<=clock_timestamp();
 return query with candidates as (
 select tenant_id,destination,event_key from sellerpiece_r2_lab.outbox
 where attempts<5 and ((status='pending' and available_at<=clock_timestamp()) or (status='leased' and lease_until<=clock_timestamp()))
 order by available_at,tenant_id,destination,event_key for update skip locked limit p_limit
 ) update sellerpiece_r2_lab.outbox o set status='leased',attempts=o.attempts+1,lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '30 seconds'
 from candidates c where (o.tenant_id,o.destination,o.event_key)=(c.tenant_id,c.destination,c.event_key) returning o.*;
end $$;
create function sellerpiece_r2_lab.finish_delivery(p_tenant uuid,p_destination text,p_key text,p_token uuid,p_success boolean) returns void
language plpgsql security invoker set search_path='' as $$
begin
 update sellerpiece_r2_lab.outbox set status=case when p_success then 'sent' when attempts>=5 then 'dead' else 'pending' end,
 available_at=clock_timestamp()+make_interval(secs=>least(300,power(2,attempts)::int)),lease_token=null,lease_until=null
 where tenant_id=p_tenant and destination=p_destination and event_key=p_key and status='leased' and lease_token=p_token and lease_until>clock_timestamp();
 if not found then raise exception 'Expired or foreign delivery lease';end if;
end $$;
alter table sellerpiece_r2_lab.outbox enable row level security;
revoke all on sellerpiece_r2_lab.outbox from public,anon,authenticated;
grant all on sellerpiece_r2_lab.outbox to service_role;
revoke all on function sellerpiece_r2_lab.enqueue(uuid,text,text,jsonb),sellerpiece_r2_lab.claim_delivery(int),sellerpiece_r2_lab.finish_delivery(uuid,text,text,uuid,boolean) from public,anon,authenticated;
grant execute on function sellerpiece_r2_lab.enqueue(uuid,text,text,jsonb),sellerpiece_r2_lab.claim_delivery(int),sellerpiece_r2_lab.finish_delivery(uuid,text,text,uuid,boolean) to service_role;


do $$ declare t text; begin for t in select tablename from pg_tables where schemaname='sellerpiece_r2_lab' loop execute format('create policy service_only on sellerpiece_r2_lab.%I to service_role using(true) with check(true)',t); end loop; end $$;
commit;
