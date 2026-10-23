-- Function-only rollback; retain all application records.
begin;
create or replace function sellerpiece_r25_v2.save_automation_state(p_tenant uuid,p_expected bigint,p_state jsonb,p_actor uuid) returns void language plpgsql security invoker set search_path='' as $$
declare actual bigint; t text; key_name text; record jsonb; record_id text; append_only boolean;
begin
 if not exists(select 1 from sellerpiece_r25_v2.memberships where tenant_id=p_tenant and user_id=p_actor and role in ('owner','admin')) then raise exception 'Writer access required'; end if;
 insert into sellerpiece_r25_v2.automation_state(tenant_id,revision,data) values(p_tenant,0,'{}') on conflict do nothing;
 select revision into actual from sellerpiece_r25_v2.automation_state where tenant_id=p_tenant for update;
 if actual<>p_expected or (p_state->>'revision')::bigint<>p_expected+1 then raise exception 'Automation changed; retry from current state'; end if;
 update sellerpiece_r25_v2.automation_state set revision=p_expected+1,data=p_state,updated_at=now() where tenant_id=p_tenant;
 for t,key_name in select * from (values ('repricing_rules','rules'),('repricing_assignments','assignments'),('competitor_observations','observations'),('managed_campaigns','campaigns'),('ad_groups','adGroups'),('ad_targets','targets'),('search_term_performance','searchTerms'),('ppc_automation_rules','ppcRules'),('automation_execution_logs','executions'),('seller_approvals','approvals')) as mapping(t,k) loop
  append_only:=t in ('competitor_observations','automation_execution_logs','seller_approvals');
  for record in select value from jsonb_array_elements(coalesce(p_state->key_name,'[]')) loop
   record_id:=case when t='repricing_assignments' then record->>'productId' else record->>'id' end;
   if append_only then execute format('insert into sellerpiece_r25_v2.%I(tenant_id,id,data) values($1,$2,$3) on conflict do nothing',t) using p_tenant,record_id,record;
   else execute format('insert into sellerpiece_r25_v2.%I(tenant_id,id,data) values($1,$2,$3) on conflict(tenant_id,id) do update set data=excluded.data',t) using p_tenant,record_id,record; end if;
   if t='ad_targets' and record->>'kind' in ('Keyword','Negative keyword') then insert into sellerpiece_r25_v2.ad_keywords(tenant_id,id,data) values(p_tenant,record_id,record) on conflict(tenant_id,id) do update set data=excluded.data; end if;
   if t='automation_execution_logs' and record->>'module'='repricer' then
    insert into sellerpiece_r25_v2.repricing_events(tenant_id,id,data) values(p_tenant,record_id,record) on conflict do nothing;
    if record->>'action'='price' and record->>'status'='Applied (simulation)' then insert into sellerpiece_r25_v2.price_history(tenant_id,id,data) values(p_tenant,record_id,record) on conflict do nothing; end if;
   end if;
  end loop;
 end loop;
 insert into sellerpiece_r25_v2.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_state_saved',(p_expected+1)::text);
end $$;
create or replace function sellerpiece_r25_v2.prune_removed_repricing_profiles() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  delete from sellerpiece_r25_v2.repricing_rules r where r.tenant_id=new.tenant_id
    and not exists(select 1 from jsonb_array_elements(coalesce(new.data->'rules','[]'::jsonb)) x where x->>'id'=r.id);
  return new;
end $$;
commit;
