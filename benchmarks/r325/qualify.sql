-- Dedicated synthetic schema only. SQL role/claim fixtures, not managed Auth.
begin;
do $$
declare
 a uuid:='11111111-1111-4111-8111-111111111111'; b uuid:='22222222-2222-4222-8222-222222222222';
 actor_a uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; actor_b uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 event uuid:=gen_random_uuid(); cancelled uuid:=gen_random_uuid(); expired uuid:=gen_random_uuid();
 payload jsonb; receipt jsonb; replay jsonb; page jsonb; next_page jsonb; observed jsonb; before_version bigint; changed int;
 metrics jsonb:='{}'; samples jsonb; kind text; i int;
begin
 observed:=sellerpiece_r325_20261026.automation_v3_bootstrap(a,actor_a);
 if jsonb_array_length(observed->'state'->'models')<>0 or jsonb_array_length(observed->'state'->'observations')<>0 then raise exception 'Bootstrap leaked heavy bodies';end if;
 begin perform sellerpiece_r325_20261026.automation_v3_bootstrap(b,actor_a);raise exception 'Foreign bootstrap unexpectedly allowed';
 exception when others then if sqlerrm not like '%access denied%' then raise;end if;end;
 observed:=sellerpiece_r325_20261026.automation_v3_details(a,actor_a,array['audit-0']);
 if observed#>>'{state,models,0,financial,identity,tenantId}'<>a::text then raise exception 'Wrong detail tenant';end if;
 observed:=sellerpiece_r325_20261026.automation_v3_details(b,actor_b,array['audit-0']);
 if observed#>>'{state,models,0,financial,identity,tenantId}'<>b::text then raise exception 'Wrong foreign detail tenant';end if;

 -- Exercise database RLS directly with synthetic claims. No managed user minted.
 perform set_config('request.jwt.claim.sub',actor_a::text,true);
 execute 'set local role authenticated';
 if (select count(*) from sellerpiece_r325_20261026.products)<>100 then raise exception 'Cross-tenant SELECT exposed records';end if;
 update sellerpiece_r325_20261026.products set data=data where tenant_id=b;get diagnostics changed=row_count;
 if changed<>0 then raise exception 'Cross-tenant UPDATE allowed';end if;
 begin perform sellerpiece_r325_20261026.automation_v325_pending(a,actor_a);raise exception 'Privileged RPC exposed';exception when insufficient_privilege then null;end;
 execute 'reset role';

 select version into before_version from sellerpiece_r325_20261026.automation_v3_listings where tenant_id=a and product_id='audit-0';
 update sellerpiece_r325_20261026.products set data=data where tenant_id=a;
 if (select version from sellerpiece_r325_20261026.automation_v3_listings where tenant_id=a and product_id='audit-0')<>before_version+1 then raise exception 'Batched invalidation mismatch';end if;
 if (select version from sellerpiece_r325_20261026.automation_v3_listings where tenant_id=b and product_id='audit-0')<>1 then raise exception 'Foreign version changed';end if;
 before_version:=before_version+1;
 payload:=jsonb_build_object('eventId',event,'configVersion',1,'listingVersions',jsonb_build_array(jsonb_build_object('productId','audit-0','version',before_version)),'action','{"type":"pauseListings","productIds":["audit-0"]}'::jsonb);
 perform sellerpiece_r325_20261026.automation_v325_prepare(a,actor_a,event,payload,false);
 if sellerpiece_r325_20261026.automation_v325_operation(a,actor_a,event,false)?'payload' then raise exception 'Public status exposed body';end if;
 receipt:=sellerpiece_r325_20261026.automation_v3_commit(a,actor_a,event,payload-'eventId',1,payload->'listingVersions',
  (select jsonb_build_array(jsonb_build_object('kind','assignments','id','audit-0','expectedVersion',r.version,'data',r.data||'{"enabled":false}'::jsonb)) from sellerpiece_r325_20261026.automation_v3_records r where r.tenant_id=a and r.kind='assignments' and r.id='audit-0'));
 replay:=sellerpiece_r325_20261026.automation_v3_replay(a,actor_a,event,payload-'eventId');
 if receipt<>replay or (select count(*) from sellerpiece_r325_20261026.automation_v3_receipts where tenant_id=a and id=event)<>1 then raise exception 'Replay mismatch';end if;
 if (select o.payload is not null from sellerpiece_r325_20261026.automation_v325_operations o where tenant_id=a and id=event) then raise exception 'Completed body retained';end if;
 if sellerpiece_r325_20261026.automation_v325_operation(b,actor_b,event,false)->>'status'<>'missing' then raise exception 'Receipt crossed tenants';end if;

 perform sellerpiece_r325_20261026.automation_v325_cancel(a,actor_a,cancelled);
 begin perform sellerpiece_r325_20261026.automation_v3_commit(a,actor_a,cancelled,'{}',1,'[]','[]');raise exception 'Cancelled event committed';
 exception when others then if sqlerrm not like '%cancelled%' then raise;end if;end;
 payload:=jsonb_set(payload,'{eventId}',to_jsonb(expired));
 perform sellerpiece_r325_20261026.automation_v325_prepare(a,actor_a,expired,payload,false);
 update sellerpiece_r325_20261026.automation_v325_operations set expires_at=clock_timestamp()-interval '1 second' where tenant_id=a and id=expired;
 if sellerpiece_r325_20261026.automation_v325_operation(a,actor_a,expired,true)->>'status'<>'expired' then raise exception 'Expired operation resumed';end if;
 begin perform sellerpiece_r325_20261026.automation_v3_commit(a,actor_a,expired,payload-'eventId',1,'[]','[]');raise exception 'Expired event committed';
 exception when others then if sqlerrm not like '%expired%' then raise;end if;end;

 insert into sellerpiece_r325_20261026.automation_v3_records(tenant_id,kind,id,entity_id,version,data)
 select a,'observations','retained-'||g,'audit-0',1,r.data||jsonb_build_object('id','retained-'||g,'observedAt','2026-10-12T10:00:00Z')
 from generate_series(1,1000) g cross join sellerpiece_r325_20261026.automation_v3_records r where r.tenant_id=a and r.kind='observations' and r.entity_id='audit-0';
 page:=sellerpiece_r325_20261026.automation_v3_page(a,actor_a,'observations',null,50,'audit-0');
 next_page:=sellerpiece_r325_20261026.automation_v3_page(a,actor_a,'observations',(page->>'nextCursor')::bigint,50,'audit-0');
 if jsonb_array_length(page->'items')<>50 or jsonb_array_length(next_page->'items')<>50 or exists(select 1 from jsonb_array_elements(page->'items') x join jsonb_array_elements(next_page->'items') y on x->>'id'=y->>'id') then raise exception 'Cursor pagination mismatch';end if;
 if exists(select 1 from jsonb_array_elements(page->'items') x where x#>>'{data,binding,tenantId}'<>a::text) then raise exception 'History crossed tenants';end if;
 foreach kind in array array['bootstrap','details','history'] loop
  samples:='[]';for i in 1..6 loop observed:=sellerpiece_r325_20261026_private.measure_read(a,actor_a,kind);if i>1 then samples:=samples||jsonb_build_array(observed);end if;end loop;
  metrics:=metrics||jsonb_build_object(kind,samples);
 end loop;
 insert into sellerpiece_r325_20261026_private.qualification_results values('qualification',jsonb_build_object('at',clock_timestamp(),'status','passed','tenantCount',2,'listingsPerTenant',100,'retainedObservations',1000,'sqlRlsClaimFixture',true,'managedAuth',false,'postgrest',false,'replay',true,'cancelFence',true,'expiryFence',true,'pagination',true,'metrics',metrics));
end $$;
commit;
select data from sellerpiece_r325_20261026_private.qualification_results where id='qualification';
