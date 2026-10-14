begin;
create table public.automation_state(tenant_id uuid primary key references public.tenants(id) on delete cascade,revision bigint not null default 0,data jsonb not null,updated_at timestamptz not null default now());
alter table public.automation_state enable row level security;
create policy tenant_read on public.automation_state for select to authenticated using(exists(select 1 from public.memberships m where m.tenant_id=automation_state.tenant_id and m.user_id=(select auth.uid())));
grant select on public.automation_state to authenticated; grant all on public.automation_state to service_role;
do $$ declare t text; begin
 foreach t in array array['repricing_rules','repricing_assignments','competitor_observations','repricing_events','price_history','advertising_accounts','managed_campaigns','ad_groups','ad_keywords','ad_targets','search_term_performance','ppc_automation_rules','automation_execution_logs','seller_approvals'] loop
  execute format('create table public.%I(tenant_id uuid not null references public.tenants(id) on delete cascade,id text not null,data jsonb not null,created_at timestamptz not null default now(),primary key(tenant_id,id))',t);
  execute format('alter table public.%I enable row level security',t);
  execute format('create policy tenant_read on public.%I for select to authenticated using(exists(select 1 from public.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',t,t);
  execute format('grant select on public.%I to authenticated',t); execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;
create index repricing_events_by_time on public.repricing_events(tenant_id,created_at desc);
create index automation_logs_by_time on public.automation_execution_logs(tenant_id,created_at desc);
create function public.save_automation_state(p_tenant uuid,p_expected bigint,p_state jsonb,p_actor uuid) returns void language plpgsql security invoker set search_path='' as $$
declare actual bigint; t text; key_name text; record jsonb; record_id text; append_only boolean;
begin
 if not exists(select 1 from public.memberships where tenant_id=p_tenant and user_id=p_actor and role in ('owner','admin')) then raise exception 'Writer access required'; end if;
 insert into public.automation_state(tenant_id,revision,data) values(p_tenant,0,'{}') on conflict do nothing;
 select revision into actual from public.automation_state where tenant_id=p_tenant for update;
 if actual<>p_expected or (p_state->>'revision')::bigint<>p_expected+1 then raise exception 'Automation changed; retry from current state'; end if;
 update public.automation_state set revision=p_expected+1,data=p_state,updated_at=now() where tenant_id=p_tenant;
 for t,key_name in select * from (values ('repricing_rules','rules'),('repricing_assignments','assignments'),('competitor_observations','observations'),('managed_campaigns','campaigns'),('ad_groups','adGroups'),('ad_targets','targets'),('search_term_performance','searchTerms'),('ppc_automation_rules','ppcRules'),('automation_execution_logs','executions'),('seller_approvals','approvals')) as mapping(t,k) loop
  append_only:=t in ('competitor_observations','automation_execution_logs','seller_approvals');
  for record in select value from jsonb_array_elements(coalesce(p_state->key_name,'[]')) loop
   record_id:=case when t='repricing_assignments' then record->>'productId' else record->>'id' end;
   if append_only then execute format('insert into public.%I(tenant_id,id,data) values($1,$2,$3) on conflict do nothing',t) using p_tenant,record_id,record;
   else execute format('insert into public.%I(tenant_id,id,data) values($1,$2,$3) on conflict(tenant_id,id) do update set data=excluded.data',t) using p_tenant,record_id,record; end if;
   if t='ad_targets' and record->>'kind' in ('Keyword','Negative keyword') then insert into public.ad_keywords(tenant_id,id,data) values(p_tenant,record_id,record) on conflict(tenant_id,id) do update set data=excluded.data; end if;
   if t='automation_execution_logs' and record->>'module'='repricer' then
    insert into public.repricing_events(tenant_id,id,data) values(p_tenant,record_id,record) on conflict do nothing;
    if record->>'action'='price' and record->>'status'='Applied (simulation)' then insert into public.price_history(tenant_id,id,data) values(p_tenant,record_id,record) on conflict do nothing; end if;
   end if;
  end loop;
 end loop;
 insert into public.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'automation_state_saved',(p_expected+1)::text);
end $$;
revoke execute on function public.save_automation_state(uuid,bigint,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.save_automation_state(uuid,bigint,jsonb,uuid) to service_role;
commit;
