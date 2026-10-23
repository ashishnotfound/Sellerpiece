-- Bounded synthetic tests, no seller/auth/storage/API calls.
create function sellerpiece_r2_lab.benchmark(p_count int,p_mode text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare s jsonb; start_at timestamptz; initial_ms numeric; repeat_ms numeric; changed_ms numeric; before_ctids jsonb; changed_rows int; bytes bigint;
begin
 if p_count not between 1 and 5000 or p_mode not in ('baseline','optimized') then raise exception 'Unsupported benchmark'; end if;
 truncate sellerpiece_r2_lab.automation_state,sellerpiece_r2_lab.audit_logs,
 sellerpiece_r2_lab.repricing_rules,sellerpiece_r2_lab.repricing_assignments,sellerpiece_r2_lab.competitor_observations,
 sellerpiece_r2_lab.repricing_events,sellerpiece_r2_lab.price_history,sellerpiece_r2_lab.ad_keywords,
 sellerpiece_r2_lab.managed_campaigns,sellerpiece_r2_lab.ad_groups,sellerpiece_r2_lab.ad_targets,
 sellerpiece_r2_lab.search_term_performance,sellerpiece_r2_lab.ppc_automation_rules,
 sellerpiece_r2_lab.automation_execution_logs,sellerpiece_r2_lab.seller_approvals;
 select jsonb_build_object('revision',1,'rules',jsonb_build_array(jsonb_build_object('id','shared','strategy','Match lowest')),
 'assignments',jsonb_agg(jsonb_build_object('productId','sku-'||i,'enabled',true)),
 'observations',jsonb_agg(jsonb_build_object('id','offer-'||i,'ownPrice',10000,'evidence',repeat(md5(i::text),64))),
 'models',jsonb_agg(jsonb_build_object('productId','sku-'||i,'synthetic',true,'evidence',repeat(md5((i+1)::text),64))),
 'proposals',jsonb_agg(jsonb_build_object('id','decision-'||i,'status','Recommended','synthetic',true,'explanation',repeat(md5((i+2)::text),32))),
 'executions',jsonb_build_array(jsonb_build_object('id','simulation','module','repricer','action','price','status','Applied (simulation)')))
 into s from generate_series(1,p_count) i;
 bytes:=octet_length(s::text);
 start_at:=clock_timestamp();
 if p_mode='baseline' then perform sellerpiece_r2_lab.save_baseline('11111111-1111-4111-8111-111111111111',0,s,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
 else perform sellerpiece_r2_lab.save_optimized('11111111-1111-4111-8111-111111111111',0,s,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'); end if;
 initial_ms:=extract(epoch from clock_timestamp()-start_at)*1000;
 select jsonb_object_agg(id,ctid::text) into before_ctids from sellerpiece_r2_lab.repricing_assignments;
 s:=jsonb_set(s,'{revision}','2'); start_at:=clock_timestamp();
 if p_mode='baseline' then perform sellerpiece_r2_lab.save_baseline('11111111-1111-4111-8111-111111111111',1,s,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
 else perform sellerpiece_r2_lab.save_optimized('11111111-1111-4111-8111-111111111111',1,s,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'); end if;
 repeat_ms:=extract(epoch from clock_timestamp()-start_at)*1000;
 select count(*) into changed_rows from sellerpiece_r2_lab.repricing_assignments where ctid::text is distinct from before_ctids->>id;
 s:=jsonb_set(jsonb_set(s,'{revision}','3'),'{assignments,0,enabled}','false'); start_at:=clock_timestamp();
 if p_mode='baseline' then perform sellerpiece_r2_lab.save_baseline('11111111-1111-4111-8111-111111111111',2,s,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
 else perform sellerpiece_r2_lab.save_optimized('11111111-1111-4111-8111-111111111111',2,s,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'); end if;
 changed_ms:=extract(epoch from clock_timestamp()-start_at)*1000;
 if (select data from sellerpiece_r2_lab.automation_state) is distinct from s then raise exception 'Canonical state mismatch';end if;
 if (select count(*) from sellerpiece_r2_lab.repricing_assignments)<>p_count or (select count(*) from sellerpiece_r2_lab.competitor_observations)<>p_count then raise exception 'Projection count mismatch'; end if;
 return jsonb_build_object('count',p_count,'mode',p_mode,'initial_ms',initial_ms,'unchanged_ms',repeat_ms,'one_edit_ms',changed_ms,'unchanged_assignment_rewrites',changed_rows,'canonical_bytes',bytes,'history_preserved',(select count(*)=1 from sellerpiece_r2_lab.price_history));
end $$;

-- Experimental transport contract, deliberately not connected to application data.
create table sellerpiece_r2_lab.inbox(origin text not null,tenant_id uuid not null,event_key text not null,payload jsonb not null,primary key(origin,tenant_id,event_key));
create table sellerpiece_r2_lab.replica_versions(tenant_id uuid not null,entity_id text not null,revision bigint not null check(revision>0),payload jsonb not null,primary key(tenant_id,entity_id,revision));
create table sellerpiece_r2_lab.replica_current(tenant_id uuid not null,entity_id text not null,revision bigint not null,payload jsonb not null,primary key(tenant_id,entity_id),foreign key(tenant_id,entity_id,revision) references sellerpiece_r2_lab.replica_versions);
create function sellerpiece_r2_lab.accept_batch(p_origin text,p_tenant uuid,p_events jsonb) returns int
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
