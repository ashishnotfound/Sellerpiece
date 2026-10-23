begin;
create table sellerpiece_r2_lab.replica_versions(tenant_id uuid not null,entity_id text not null,revision bigint not null check(revision>0),payload jsonb not null,primary key(tenant_id,entity_id,revision));
create table sellerpiece_r2_lab.replica_current(tenant_id uuid not null,entity_id text not null,revision bigint not null,payload jsonb not null,primary key(tenant_id,entity_id),foreign key(tenant_id,entity_id,revision) references sellerpiece_r2_lab.replica_versions);
create or replace function sellerpiece_r2_lab.accept_batch(p_origin text,p_tenant uuid,p_events jsonb) returns int
language plpgsql security invoker set search_path='' as $$
declare inserted int;
begin
 if p_origin is distinct from 'sellerpiece-core-r2-test' or p_tenant is distinct from '11111111-1111-4111-8111-111111111111'::uuid then raise exception 'Unauthorized synthetic envelope';end if;
 if jsonb_typeof(p_events) is distinct from 'array' or jsonb_array_length(p_events)>100 or octet_length(p_events::text)>1048576 then raise exception 'Batch exceeds 100 events or 1 MiB';end if;
 if exists(select 1 from jsonb_array_elements(p_events) x where jsonb_typeof(x) is distinct from 'object' or coalesce(length(x->>'id'),0) not between 1 and 200) then raise exception 'Invalid event';end if;
 if (select count(*)<>count(distinct x->>'id') from jsonb_array_elements(p_events) x) then raise exception 'Duplicate event IDs within batch';end if;
 if exists(select 1 from jsonb_array_elements(p_events) x where x ? 'entityId' and
  (coalesce(length(x->>'entityId'),0) not between 1 and 200 or jsonb_typeof(x->'revision') is distinct from 'number' or coalesce(x->>'revision','') !~ '^[1-9][0-9]{0,15}$')) then raise exception 'Invalid entity revision';end if;
 -- A unique-key conflict locks its current row before checking payload equality.
 insert into sellerpiece_r2_lab.inbox as target(origin,tenant_id,event_key,payload)
 select p_origin,p_tenant,x->>'id',x from jsonb_array_elements(p_events) x
 on conflict(origin,tenant_id,event_key) do update set payload=target.payload
 where target.payload is distinct from excluded.payload;
 get diagnostics inserted=row_count;
 if exists(select 1 from sellerpiece_r2_lab.inbox i join jsonb_array_elements(p_events) x on i.event_key=x->>'id' where i.origin=p_origin and i.tenant_id=p_tenant and i.payload is distinct from x) then raise exception 'Idempotency payload conflict';end if;
 if exists(select 1 from jsonb_array_elements(p_events) x where x ? 'entityId' group by x->>'entityId',x->>'revision' having count(distinct x-'id')>1) then raise exception 'Entity revision conflict';end if;
 -- Immutable entity versions make conflicting replays detectable even after a
 -- newer version has arrived. Event IDs are transport metadata, not state.
 insert into sellerpiece_r2_lab.replica_versions as target(tenant_id,entity_id,revision,payload)
 select distinct p_tenant,x->>'entityId',(x->>'revision')::bigint,x-'id' from jsonb_array_elements(p_events) x where x ? 'entityId'
 order by x->>'entityId',(x->>'revision')::bigint
 on conflict(tenant_id,entity_id,revision) do update set payload=target.payload;
 if exists(select 1 from sellerpiece_r2_lab.replica_versions v join jsonb_array_elements(p_events) x on v.entity_id=x->>'entityId' and v.revision=(x->>'revision')::bigint where v.tenant_id=p_tenant and v.payload is distinct from x-'id') then raise exception 'Entity revision conflict';end if;
 insert into sellerpiece_r2_lab.replica_current as target(tenant_id,entity_id,revision,payload)
 select p_tenant,entity_id,revision,payload from (
  select distinct on (x->>'entityId') x->>'entityId' entity_id,(x->>'revision')::bigint revision,x-'id' payload
  from jsonb_array_elements(p_events) x where x ? 'entityId' order by x->>'entityId',(x->>'revision')::bigint desc
 ) latest on conflict(tenant_id,entity_id) do update set revision=excluded.revision,payload=excluded.payload where target.revision<excluded.revision;
 return inserted;
end $$;
do $$ declare t text; begin foreach t in array array['replica_versions','replica_current'] loop
execute format('alter table sellerpiece_r2_lab.%I enable row level security',t);
execute format('revoke all on sellerpiece_r2_lab.%I from public,anon,authenticated',t);
execute format('grant all on sellerpiece_r2_lab.%I to service_role',t);
execute format('create policy service_only on sellerpiece_r2_lab.%I to service_role using(true) with check(true)',t);
end loop;end $$;
commit;
