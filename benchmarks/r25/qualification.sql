begin;
do $q$ declare before_state jsonb; err text; s jsonb;
begin
 before_state:=sellerpiece_r25_v2.snapshot();
 if (select revision from sellerpiece_r25_v2.automation_state where tenant_id='11111111-1111-4111-8111-111111111111')<>3 then raise exception 'Qualification requires starting revision 3';end if;
 if not exists(select 1 from sellerpiece_r25_v2.products where tenant_id='22222222-2222-4222-8222-222222222222') then raise exception 'Missing foreign product fixture';end if;
 begin
 perform sellerpiece_r25_v2.save_automation_state('22222222-2222-4222-8222-222222222222',0,'{"revision":1}','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
 exception when others then err:=sqlerrm; end;
 if err is null or err not like '%Writer%' then raise exception 'Foreign writer was not rejected';end if;
 if before_state is distinct from sellerpiece_r25_v2.snapshot() then raise exception 'Rejected foreign write changed records';end if;
 err:=null;
 select data into s from sellerpiece_r25_v2.automation_state where tenant_id='11111111-1111-4111-8111-111111111111';
 begin perform sellerpiece_r25_v2.save_automation_state('11111111-1111-4111-8111-111111111111',3,jsonb_set(jsonb_set(s,'{revision}','4'),'{assignments}','[{}]'),'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
 exception when others then err:=sqlerrm; end;
 if err is null or err not like '%null value in column%id%' then raise exception 'Malformed save did not exercise projection validation: %',err;end if;
 if before_state is distinct from sellerpiece_r25_v2.snapshot() then raise exception 'Malformed save partially persisted';end if;
end $q$;
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
do $q$ declare err text; begin
if (select count(*) from sellerpiece_r25_v2.automation_state)<>1 or (select count(*) from sellerpiece_r25_v2.tenants)<>1 then raise exception 'Tenant read mismatch';end if;
if exists(select 1 from sellerpiece_r25_v2.products where tenant_id='22222222-2222-4222-8222-222222222222') then raise exception 'Foreign rows exposed';end if;
begin perform sellerpiece_r25_v2.save_automation_state('11111111-1111-4111-8111-111111111111',3,'{"revision":4}','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
exception when insufficient_privilege then err:=sqlerrm;end;
if err is null then raise exception 'Client privileged call accepted';end if;
end $q$;
reset role;
set local role service_role;
select sellerpiece_r25_v2.save_automation_state('11111111-1111-4111-8111-111111111111',3,
(select jsonb_set(jsonb_set(data,'{revision}','4'),'{assignments}',(select jsonb_agg(jsonb_build_object('productId','large-'||i,'enabled',true)) from generate_series(1,5000)i)) from sellerpiece_r25_v2.automation_state where tenant_id='11111111-1111-4111-8111-111111111111'),'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
commit;
select revision,jsonb_array_length(data->'assignments') assignments,(select count(*) from sellerpiece_r25_v2.repricing_assignments) projection_assignments,
(select count(*) from sellerpiece_r25_v2.audit_logs) audits,has_function_privilege('anon','sellerpiece_r25_v2.save_automation_state(uuid,bigint,jsonb,uuid)','execute') anon_execute,
has_function_privilege('authenticated','sellerpiece_r25_v2.save_automation_state(uuid,bigint,jsonb,uuid)','execute') client_execute from sellerpiece_r25_v2.automation_state;
