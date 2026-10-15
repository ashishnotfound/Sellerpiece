begin;
create table public.listing_definitions(
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 id uuid not null default gen_random_uuid(),seller_id text not null,marketplace text not null check(marketplace in ('IN','US')),
 product_type text not null,requirements text not null check(requirements in ('LISTING','LISTING_OFFER')),
 fetched_at timestamptz not null default now(),version text not null,checksum text not null,schema_data jsonb not null,groups jsonb not null default '{}',
 primary key(tenant_id,id),check(jsonb_typeof(schema_data)='object')
);
create index listing_definition_lookup on public.listing_definitions(tenant_id,seller_id,marketplace,product_type,requirements,fetched_at desc);
create table public.listing_drafts(
 tenant_id uuid not null references public.tenants(id) on delete cascade,id uuid not null default gen_random_uuid(),revision bigint not null default 1 check(revision>0),
 data jsonb not null,definition_id uuid,updated_at timestamptz not null default now(),
 sku text generated always as(data->>'sku') stored,marketplace text generated always as(data->>'marketplace') stored,
 search_text text generated always as(lower(coalesce(data->>'name','')||' '||coalesce(data->>'sku',''))) stored,
 archived boolean generated always as((data->>'archived')::boolean) stored,
 primary key(tenant_id,id),foreign key(tenant_id,definition_id) references public.listing_definitions(tenant_id,id),
 check(jsonb_typeof(data)='object' and octet_length(data::text)<=250000),check(marketplace in ('IN','US')),
 check(length(data->>'name') between 1 and 200),check(length(sku)<=200)
);
create unique index listing_active_sku on public.listing_drafts(tenant_id,marketplace,sku) where archived=false and sku<>'';
create index listing_draft_page on public.listing_drafts(tenant_id,updated_at desc,id);
create table public.listing_revisions(
 tenant_id uuid not null,draft_id uuid not null,revision bigint not null,data jsonb not null,definition_id uuid,actor_id uuid not null references auth.users(id),created_at timestamptz not null default now(),
 primary key(tenant_id,draft_id,revision),foreign key(tenant_id,draft_id) references public.listing_drafts(tenant_id,id) on delete cascade
);
create index listing_revision_actor on public.listing_revisions(actor_id);
create table public.listing_submissions(
 tenant_id uuid not null,id uuid not null,draft_id uuid not null,revision bigint not null,status text not null check(status in ('intent','accepted','rejected','uncertain','observed')),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),result jsonb not null default '{}',
 primary key(tenant_id,id),foreign key(tenant_id,draft_id,revision) references public.listing_revisions(tenant_id,draft_id,revision)
);
create index listing_submission_history on public.listing_submissions(tenant_id,draft_id,created_at desc);
do $$declare t text;begin
 foreach t in array array['listing_definitions','listing_drafts','listing_revisions','listing_submissions'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('create policy tenant_read on public.%I for select to authenticated using(exists(select 1 from public.memberships m where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid())))',t,t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;
create function private.listing_writer(p_actor uuid,p_tenant uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.memberships m join public.account_profiles a on a.user_id=m.user_id join auth.users u on u.id=a.user_id
 where m.user_id=p_actor and m.tenant_id=p_tenant and m.role in ('owner','admin') and a.approval='approved' and u.email_confirmed_at is not null)
$$;
revoke all on function private.listing_writer(uuid,uuid) from public,anon,authenticated;
grant execute on function private.listing_writer(uuid,uuid) to service_role;
create function public.save_listing_draft(p_actor uuid,p_tenant uuid,p_id uuid,p_expected bigint,p_data jsonb,p_definition uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare actual bigint; saved public.listing_drafts;
begin
 if not private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 if p_data->>'marketplace' not in ('IN','US') or length(trim(p_data->>'name')) not between 1 and 200 or octet_length(p_data::text)>250000 then raise exception 'Invalid listing draft';end if;
 if p_definition is not null and not exists(select 1 from public.listing_definitions where tenant_id=p_tenant and id=p_definition and marketplace=p_data->>'marketplace' and product_type=p_data->>'productType' and requirements=case when p_data->>'creationType'='offer' then 'LISTING_OFFER' else 'LISTING' end) then raise exception 'Definition scope mismatch';end if;
 if p_expected=0 then
  insert into public.listing_drafts(tenant_id,id,data,definition_id) values(p_tenant,p_id,p_data,p_definition) returning * into saved;
 else
  select revision into actual from public.listing_drafts where tenant_id=p_tenant and id=p_id for update;
  if actual is null or actual<>p_expected then raise exception 'Listing draft changed; reload before saving';end if;
  update public.listing_drafts set data=p_data,definition_id=p_definition,revision=revision+1,updated_at=now() where tenant_id=p_tenant and id=p_id returning * into saved;
 end if;
 insert into public.listing_revisions(tenant_id,draft_id,revision,data,definition_id,actor_id) values(p_tenant,p_id,saved.revision,p_data,p_definition,p_actor);
 insert into public.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'listing_draft_saved','listing_draft:'||p_id::text);
 return to_jsonb(saved);
end $$;
revoke all on function public.save_listing_draft(uuid,uuid,uuid,bigint,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.save_listing_draft(uuid,uuid,uuid,bigint,jsonb,uuid) to service_role;
create function public.record_listing_submission(p_actor uuid,p_tenant uuid,p_id uuid,p_draft uuid,p_revision bigint,p_status text,p_result jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare saved public.listing_submissions; actual bigint;
begin
 if not private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 select * into saved from public.listing_submissions where tenant_id=p_tenant and id=p_id for update;
 if found then
  if saved.draft_id<>p_draft or saved.revision<>p_revision then raise exception 'Submission request ID already used';end if;
  if p_status='intent' then return to_jsonb(saved)||'{"replayed":true}';end if;
  if saved.status not in ('intent','accepted','uncertain','observed') then return to_jsonb(saved)||'{"replayed":true}';end if;
  update public.listing_submissions set status=p_status,result=result||p_result,updated_at=now() where tenant_id=p_tenant and id=p_id returning * into saved;
 else
  if p_status<>'intent' then raise exception 'Submission intent required';end if;
  select revision into actual from public.listing_drafts where tenant_id=p_tenant and id=p_draft and not archived for update;
  if actual is null or actual<>p_revision then raise exception 'Listing draft changed; reload before submission';end if;
  insert into public.listing_submissions(tenant_id,id,draft_id,revision,status,result) values(p_tenant,p_id,p_draft,p_revision,p_status,p_result) returning * into saved;
 end if;
 insert into public.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'listing_submission_'||p_status,'listing_submission:'||p_id::text);
 return to_jsonb(saved)||'{"replayed":false}';
end $$;
revoke all on function public.record_listing_submission(uuid,uuid,uuid,uuid,bigint,text,jsonb) from public,anon,authenticated;
grant execute on function public.record_listing_submission(uuid,uuid,uuid,uuid,bigint,text,jsonb) to service_role;
commit;
