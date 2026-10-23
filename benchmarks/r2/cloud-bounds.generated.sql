begin;
create or replace function sellerpiece_r2_lab.enqueue(p_tenant uuid,p_destination text,p_key text,p_payload jsonb) returns void
language plpgsql security invoker set search_path='' as $$
begin
 if p_tenant<>'11111111-1111-4111-8111-111111111111'::uuid or length(p_key) not between 1 and 200 or octet_length(jsonb_build_array(p_payload)::text)>1048576 then raise exception 'Invalid synthetic event';end if;
 insert into sellerpiece_r2_lab.outbox as target(tenant_id,destination,event_key,payload)
 values(p_tenant,p_destination,p_key,p_payload) on conflict(tenant_id,destination,event_key) do update set payload=target.payload;
 if exists(select 1 from sellerpiece_r2_lab.outbox where tenant_id=p_tenant and destination=p_destination and event_key=p_key and payload is distinct from p_payload) then raise exception 'Idempotency payload conflict';end if;
end $$;
create or replace function sellerpiece_r2_lab.claim_delivery(p_limit int) returns setof sellerpiece_r2_lab.outbox
language plpgsql security invoker set search_path='' as $$
begin
 if p_limit is null or p_limit not between 1 and 100 then raise exception 'Claim limit must be 1..100';end if;
 with expired as (
 select tenant_id,destination,event_key from sellerpiece_r2_lab.outbox where attempts=5 and status='leased' and lease_until<=clock_timestamp()
 order by lease_until,tenant_id,destination,event_key for update skip locked limit p_limit
 ) update sellerpiece_r2_lab.outbox o set status='dead',lease_token=null,lease_until=null from expired e
 where (o.tenant_id,o.destination,o.event_key)=(e.tenant_id,e.destination,e.event_key);
 return query with candidates as (
 select tenant_id,destination,event_key from sellerpiece_r2_lab.outbox
 where attempts<5 and ((status='pending' and available_at<=clock_timestamp()) or (status='leased' and lease_until<=clock_timestamp()))
 order by available_at,tenant_id,destination,event_key for update skip locked limit p_limit
 ) update sellerpiece_r2_lab.outbox o set status='leased',attempts=o.attempts+1,lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '30 seconds'
 from candidates c where (o.tenant_id,o.destination,o.event_key)=(c.tenant_id,c.destination,c.event_key) returning o.*;
end $$;
commit;
