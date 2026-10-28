-- Restores the historical service-role fallback limitation. Native/staging use only.
begin;
create or replace function private.bootstrap_seller(p_user uuid,p_name text) returns uuid
 language plpgsql security invoker set search_path='' as $$
declare workspace_id uuid;
begin
 perform 1 from auth.users where id=p_user for update;
 if not found then raise exception 'Account unavailable'; end if;
 select default_workspace into workspace_id from public.account_profiles where user_id=p_user;
 if found then return workspace_id; end if;
 insert into public.tenants(name,owner_id) values('Seller workspace',p_user) returning id into workspace_id;
 insert into public.memberships(tenant_id,user_id,role) values(workspace_id,p_user,'owner');
 insert into public.preferences(tenant_id,data) values(workspace_id,'{"businessName":"Seller workspace","timezone":"Asia/Calcutta","lowStockDays":30,"currency":"INR","country":"IN"}');
 insert into public.account_profiles(user_id,full_name,default_workspace) values(p_user,left(coalesce(nullif(trim(p_name),''),'Seller'),100),workspace_id);
 insert into public.audit_logs(tenant_id,actor_id,action,entity) values(workspace_id,p_user,'account_provisioned','workspace');
 return workspace_id;
end $$;
commit;
