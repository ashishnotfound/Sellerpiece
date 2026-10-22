begin;
-- Permit an empty bounded upload intake while retaining the existing non-empty legacy contract.
do $$declare c record;begin
 for c in select conname from pg_constraint where conrelid='public.listing_bulk_jobs'::regclass and contype='c' and pg_get_constraintdef(oid) like '%jsonb_array_length%' loop
  execute format('alter table public.listing_bulk_jobs drop constraint %I',c.conname);
 end loop;
end $$;
alter table public.listing_bulk_jobs add constraint listing_bulk_bounded_rows check(jsonb_typeof(data->'rows')='array' and jsonb_array_length(data->'rows') between case when data ? 'mass' then 0 else 1 end and 5000);
create table public.listing_media(
 tenant_id uuid not null references public.tenants(id) on delete cascade,
 id text not null check(id ~ '^[a-f0-9]{64}$'),size integer not null check(size between 1 and 5242880),
 width integer not null check(width between 100 and 10000),height integer not null check(height between 100 and 10000),
 type text not null check(type in ('image/png','image/jpeg')),created_at timestamptz not null default now(),
 primary key(tenant_id,id),check(width::bigint*height<=40000000)
);
alter table public.listing_media enable row level security;
create policy tenant_read on public.listing_media for select to authenticated using(exists(select 1 from public.memberships m where m.tenant_id=listing_media.tenant_id and m.user_id=(select auth.uid())));
-- Membership RLS on memberships also checks current verified account/session.
revoke all on public.listing_media from anon,authenticated;
grant select on public.listing_media to authenticated;
grant all on public.listing_media to service_role;
create table public.listing_mass_rows(
 tenant_id uuid not null,job_id uuid not null,row_id integer not null,input_hash text not null,
 draft_id uuid not null,created_at timestamptz not null default now(),
 primary key(tenant_id,job_id,row_id),
 foreign key(tenant_id,job_id) references public.listing_bulk_jobs(tenant_id,id),
 foreign key(tenant_id,draft_id) references public.listing_drafts(tenant_id,id)
);
create index listing_mass_draft on public.listing_mass_rows(tenant_id,draft_id);
alter table public.listing_mass_rows enable row level security;
create policy tenant_read on public.listing_mass_rows for select to authenticated using(exists(select 1 from public.memberships m where m.tenant_id=listing_mass_rows.tenant_id and m.user_id=(select auth.uid())));
revoke all on public.listing_mass_rows from anon,authenticated;
grant select on public.listing_mass_rows to authenticated;
grant all on public.listing_mass_rows to service_role;
create function public.register_listing_media(p_actor uuid,p_tenant uuid,p_meta jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare saved public.listing_media;
begin
 if not private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 insert into public.listing_media(tenant_id,id,size,width,height,type) values(p_tenant,p_meta->>'id',(p_meta->>'size')::int,(p_meta->>'width')::int,(p_meta->>'height')::int,p_meta->>'type') on conflict do nothing;
 select * into strict saved from public.listing_media where tenant_id=p_tenant and id=p_meta->>'id';
 return to_jsonb(saved);
end $$;
revoke all on function public.register_listing_media(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.register_listing_media(uuid,uuid,jsonb) to service_role;
create function public.accept_mass_listing_row(p_actor uuid,p_tenant uuid,p_job uuid,p_row integer,p_hash text,p_draft uuid,p_data jsonb,p_definition uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare previous public.listing_mass_rows; job public.listing_bulk_jobs; saved jsonb; image_id text;
begin
 if not private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 select * into strict job from public.listing_bulk_jobs where tenant_id=p_tenant and id=p_job for update;
 if not coalesce((job.data->'mass'->>'sealed')::boolean,false) then raise exception 'Sealed Mass Submit required';end if;
 select * into previous from public.listing_mass_rows where tenant_id=p_tenant and job_id=p_job and row_id=p_row;
 if found then
  if previous.input_hash<>p_hash or previous.draft_id<>p_draft then raise exception 'Accepted row changed';end if;
  return jsonb_build_object('id',previous.draft_id,'replayed',true);
 end if;
 if not exists(select 1 from jsonb_array_elements(job.data->'rows') r where (r->>'row')::int=p_row) then raise exception 'Unknown intake row';end if;
 for image_id in select jsonb_array_elements_text(coalesce(p_data->'imageAssets','[]')) loop
  if not exists(select 1 from public.listing_media where tenant_id=p_tenant and id=image_id) then raise exception 'Image scope mismatch';end if;
 end loop;
 saved=public.save_listing_draft(p_actor,p_tenant,p_draft,0,p_data,p_definition);
 insert into public.listing_mass_rows(tenant_id,job_id,row_id,input_hash,draft_id) values(p_tenant,p_job,p_row,p_hash,p_draft);
 insert into public.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'mass_listing_row_accepted','listing_draft:'||p_draft::text);
 return saved;
end $$;
revoke all on function public.accept_mass_listing_row(uuid,uuid,uuid,integer,text,uuid,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.accept_mass_listing_row(uuid,uuid,uuid,integer,text,uuid,jsonb,uuid) to service_role;
commit;
