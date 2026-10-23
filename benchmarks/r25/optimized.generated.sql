begin;

-- Retain the existing canonical JSON, writer authorization, CAS and immutable
-- event semantics. Batch each projection and avoid rewriting unchanged rows.
create or replace function sellerpiece_r25_v2.save_automation_state(p_tenant uuid,p_expected bigint,p_state jsonb,p_actor uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare actual bigint; t text; key_name text; id_key text; append_only boolean;
begin
 if not exists(select 1 from sellerpiece_r25_v2.memberships where tenant_id=p_tenant and user_id=p_actor and role in ('owner','admin')) then
  raise exception 'Writer access required';
 end if;
 if jsonb_typeof(p_state) is distinct from 'object' then raise exception 'Automation state must be an object'; end if;
 insert into sellerpiece_r25_v2.automation_state(tenant_id,revision,data) values(p_tenant,0,'{}') on conflict do nothing;
 select revision into actual from sellerpiece_r25_v2.automation_state where tenant_id=p_tenant for update;
 if actual is distinct from p_expected or (p_state->>'revision')::bigint is distinct from p_expected+1 then
  raise exception 'Automation changed; retry from current state';
 end if;
 update sellerpiece_r25_v2.automation_state set revision=p_expected+1,data=p_state,updated_at=now() where tenant_id=p_tenant;

 for t,key_name in select * from (values
  ('repricing_rules','rules'),('repricing_assignments','assignments'),('competitor_observations','observations'),
  ('managed_campaigns','campaigns'),('ad_groups','adGroups'),('ad_targets','targets'),
  ('search_term_performance','searchTerms'),('ppc_automation_rules','ppcRules'),
  ('automation_execution_logs','executions'),('seller_approvals','approvals')) as mapping(t,k)
 loop
  id_key:=case when t='repricing_assignments' then 'productId' else 'id' end;
  append_only:=t in ('competitor_observations','automation_execution_logs','seller_approvals');
  -- Legacy duplicate IDs use first historical / last editable value, as before.
  if append_only then
   execute format('insert into sellerpiece_r25_v2.%I(tenant_id,id,data)
    select $1, record_id, value from (
      select distinct on (value->>$3) value->>$3 record_id,value
      from jsonb_array_elements(coalesce($2,''[]''::jsonb)) with ordinality x(value,ordinal)
      order by value->>$3,ordinal asc
    ) records on conflict do nothing',t) using p_tenant,p_state->key_name,id_key;
  else
   execute format('insert into sellerpiece_r25_v2.%I as target(tenant_id,id,data)
    select $1, record_id, value from (
      select distinct on (value->>$3) value->>$3 record_id,value
      from jsonb_array_elements(coalesce($2,''[]''::jsonb)) with ordinality x(value,ordinal)
      order by value->>$3,ordinal desc
    ) records on conflict(tenant_id,id) do update set data=excluded.data
    where target.data is distinct from excluded.data',t) using p_tenant,p_state->key_name,id_key;
  end if;
 end loop;
 insert into sellerpiece_r25_v2.ad_keywords as target(tenant_id,id,data)
 select p_tenant,value->>'id',value from (
  select distinct on (value->>'id') value from jsonb_array_elements(coalesce(p_state->'targets','[]'::jsonb)) with ordinality x(value,ordinal)
  where value->>'kind' in ('Keyword','Negative keyword') order by value->>'id',ordinal desc
 ) records on conflict(tenant_id,id) do update set data=excluded.data where target.data is distinct from excluded.data;
 insert into sellerpiece_r25_v2.repricing_events(tenant_id,id,data)
 select p_tenant,value->>'id',value from jsonb_array_elements(coalesce(p_state->'executions','[]'::jsonb)) x(value)
 where value->>'module'='repricer' on conflict do nothing;
 insert into sellerpiece_r25_v2.price_history(tenant_id,id,data)
 select p_tenant,value->>'id',value from jsonb_array_elements(coalesce(p_state->'executions','[]'::jsonb)) x(value)
 where value->>'module'='repricer' and value->>'action'='price' and value->>'status'='Applied (simulation)' on conflict do nothing;
 insert into sellerpiece_r25_v2.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_state_saved',(p_expected+1)::text);
end $$;
revoke execute on function sellerpiece_r25_v2.save_automation_state(uuid,bigint,jsonb,uuid) from public,anon,authenticated;
grant execute on function sellerpiece_r25_v2.save_automation_state(uuid,bigint,jsonb,uuid) to service_role;

commit;
