begin;
create table public.listing_bulk_jobs(
 tenant_id uuid not null references public.tenants(id) on delete cascade,id uuid not null,actor_id uuid not null,
 revision bigint not null check(revision>0),data jsonb not null,updated_at timestamptz not null default now(),
 status text generated always as(data->>'status') stored,
 summary_data jsonb generated always as ((data-'rows'-'history'-'redo'-'report'-'counts') || coalesce(data->'counts','{}'::jsonb)) stored,
 primary key(tenant_id,id),foreign key(tenant_id,actor_id) references public.memberships(tenant_id,user_id),
 check(jsonb_typeof(data->'rows')='array' and jsonb_array_length(data->'rows') between 1 and 5000),
 check(octet_length(data::text)<=16000000),check(status in ('draft','queued','processing','waiting_authorization','completed','partially_completed','failed','cancelled','requires_reconciliation'))
);
create index listing_bulk_jobs_page on public.listing_bulk_jobs(tenant_id,updated_at desc,id);
create index listing_bulk_jobs_queue on public.listing_bulk_jobs(status,updated_at) where status in ('queued','processing');
create table public.listing_bulk_files(
 tenant_id uuid not null,id uuid not null,filename text not null,content text not null,checksum text not null,created_at timestamptz not null default now(),
 primary key(tenant_id,id),foreign key(tenant_id,id) references public.listing_bulk_jobs(tenant_id,id) on delete cascade,
 check(length(content)<=11184812)
);
create table public.listing_bulk_templates(
 tenant_id uuid not null references public.tenants(id) on delete cascade,id uuid not null,data jsonb not null,updated_at timestamptz not null default now(),
 primary key(tenant_id,id),check(octet_length(data::text)<=250000)
);
create table public.listing_bulk_claims(
 tenant_id uuid not null,marketplace text not null check(marketplace in ('IN','US')),sku text not null,job_id uuid not null,
 primary key(tenant_id,marketplace,sku),foreign key(tenant_id,job_id) references public.listing_bulk_jobs(tenant_id,id) on delete cascade
);
create index listing_bulk_claim_job on public.listing_bulk_claims(tenant_id,job_id);
do $$declare t text;begin
 foreach t in array array['listing_bulk_jobs','listing_bulk_files','listing_bulk_templates','listing_bulk_claims'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('grant all on public.%I to service_role',t);
  execute format('create policy tenant_read on public.%I for select to authenticated using(exists(select 1 from public.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',t,t);
 end loop;
end $$;
create function public.save_bulk_listing_job(p_actor uuid,p_tenant uuid,p_id uuid,p_expected bigint,p_data jsonb,p_file jsonb default null) returns jsonb language plpgsql security invoker set search_path='' as $$
declare saved public.listing_bulk_jobs;actual bigint;
begin
 if not private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 if p_expected=0 then
  insert into public.listing_bulk_jobs(tenant_id,id,actor_id,revision,data) values(p_tenant,p_id,p_actor,1,p_data) returning * into saved;
 else
  select revision into actual from public.listing_bulk_jobs where tenant_id=p_tenant and id=p_id for update;
  if actual is null or actual<>p_expected then raise exception 'Bulk job changed; reload';end if;
  update public.listing_bulk_jobs set revision=revision+1,data=p_data,updated_at=now() where tenant_id=p_tenant and id=p_id returning * into saved;
 end if;
 if p_file is not null then
  if p_expected<>0 then raise exception 'Original file is immutable';end if;
  insert into public.listing_bulk_files(tenant_id,id,filename,content,checksum) values(p_tenant,p_id,p_file->>'filename',p_file->>'content',p_file->>'checksum');
 end if;
 insert into public.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'bulk_listing_'||(p_data->>'status'),'bulk_listing:'||p_id::text);
 return to_jsonb(saved);
end $$;
revoke all on function public.save_bulk_listing_job(uuid,uuid,uuid,bigint,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.save_bulk_listing_job(uuid,uuid,uuid,bigint,jsonb,jsonb) to service_role;
create function public.save_bulk_listing_template(p_actor uuid,p_tenant uuid,p_id uuid,p_data jsonb) returns void language plpgsql security invoker set search_path='' as $$
begin
 if not private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 insert into public.listing_bulk_templates(tenant_id,id,data) values(p_tenant,p_id,p_data) on conflict(tenant_id,id) do update set data=excluded.data,updated_at=now();
end $$;
revoke all on function public.save_bulk_listing_template(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_bulk_listing_template(uuid,uuid,uuid,jsonb) to service_role;
create function public.reserve_bulk_listing_feed(p_actor uuid,p_tenant uuid,p_id uuid,p_revision bigint,p_lease text) returns void language plpgsql security invoker set search_path='' as $$
declare j public.listing_bulk_jobs; r jsonb; other uuid;
begin
 if not private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 select * into j from public.listing_bulk_jobs where tenant_id=p_tenant and id=p_id for update;
 if j.id is null or j.revision<>p_revision or j.status<>'processing' or j.data->>'leaseToken' is distinct from p_lease or (j.data->>'leaseUntil')::timestamptz<now() then raise exception 'Worker lease changed';end if;
 for r in select value from jsonb_array_elements(j.data->'rows') loop
  if length(coalesce(r->'data'->>'sku',''))=0 then raise exception 'SKU required';end if;
  insert into public.listing_bulk_claims(tenant_id,marketplace,sku,job_id) values(p_tenant,j.data->>'marketplace',r->'data'->>'sku',p_id) on conflict do nothing;
  select job_id into other from public.listing_bulk_claims where tenant_id=p_tenant and marketplace=j.data->>'marketplace' and sku=r->'data'->>'sku' for update;
  if other<>p_id then
   if not exists(select 1 from public.listing_bulk_jobs prior where prior.tenant_id=p_tenant and prior.id=other and prior.status in ('partially_completed','failed') and prior.data->>'feedId' is not null and exists(select 1 from jsonb_array_elements(prior.data->'rows') x where x->'data'->>'sku'=r->'data'->>'sku' and x->>'status'='failed')) then raise exception 'SKU reserved by another bulk submission';end if;
   update public.listing_bulk_claims set job_id=p_id where tenant_id=p_tenant and marketplace=j.data->>'marketplace' and sku=r->'data'->>'sku';
  end if;
 end loop;
end $$;
revoke all on function public.reserve_bulk_listing_feed(uuid,uuid,uuid,bigint,text) from public,anon,authenticated;
grant execute on function public.reserve_bulk_listing_feed(uuid,uuid,uuid,bigint,text) to service_role;
commit;
