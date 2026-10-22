begin;
alter table public.listing_media add column ready boolean not null default true,add column deleting boolean not null default false;
create index listing_media_cleanup on public.listing_media(tenant_id,created_at) where ready=false or deleting=true;
create or replace function public.register_listing_media(p_actor uuid,p_tenant uuid,p_meta jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare saved public.listing_media;
begin
 if not private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 insert into public.listing_media(tenant_id,id,size,width,height,type,ready) values(p_tenant,p_meta->>'id',(p_meta->>'size')::int,(p_meta->>'width')::int,(p_meta->>'height')::int,p_meta->>'type',coalesce((p_meta->>'ready')::boolean,true)) on conflict do nothing;
 select * into strict saved from public.listing_media where tenant_id=p_tenant and id=p_meta->>'id' for update;
 if saved.deleting then raise exception 'Image cleanup in progress; retry later';end if;
 if coalesce((p_meta->>'ready')::boolean,true) then update public.listing_media set ready=true where tenant_id=p_tenant and id=saved.id returning * into saved;end if;
 return to_jsonb(saved);
end $$;
-- Preserve the stable draft API while locking image rows against concurrent cleanup.
alter function public.save_listing_draft(uuid,uuid,uuid,bigint,jsonb,uuid) rename to save_listing_draft_before_media;
revoke all on function public.save_listing_draft_before_media(uuid,uuid,uuid,bigint,jsonb,uuid) from public,anon,authenticated;
create function public.save_listing_draft(p_actor uuid,p_tenant uuid,p_id uuid,p_expected bigint,p_data jsonb,p_definition uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare image text; found_image text;
begin
 if not private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 if jsonb_array_length(coalesce(p_data->'imageAssets','[]'))>9 then raise exception 'Image count exceeded';end if;
 for image in select jsonb_array_elements_text(coalesce(p_data->'imageAssets','[]')) loop
  select id into found_image from public.listing_media where tenant_id=p_tenant and id=image and ready and not deleting for share;
  if found_image is null then raise exception 'Image scope mismatch or unavailable';end if;
 end loop;
 return public.save_listing_draft_before_media(p_actor,p_tenant,p_id,p_expected,p_data,p_definition);
end $$;
revoke all on function public.save_listing_draft(uuid,uuid,uuid,bigint,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.save_listing_draft(uuid,uuid,uuid,bigint,jsonb,uuid) to service_role;
create function public.claim_listing_media_cleanup(p_actor uuid,p_tenant uuid,p_finish text default null) returns jsonb language plpgsql security invoker set search_path='' as $$
declare ids jsonb;
begin
 if not private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 if p_finish is not null then
  delete from public.listing_media where tenant_id=p_tenant and id=p_finish and deleting;
  return jsonb_build_object('removed',found);
 end if;
 with candidates as (
  select m.id from public.listing_media m where m.tenant_id=p_tenant and m.created_at<now()-interval '48 hours'
  and not exists(select 1 from public.listing_revisions r where r.tenant_id=p_tenant and coalesce(r.data->'imageAssets','[]') ? m.id)
  and not exists(select 1 from public.listing_bulk_jobs j where j.tenant_id=p_tenant and j.status<>'cancelled' and exists(select 1 from jsonb_array_elements(j.data->'rows') r where coalesce(r->'localImages','[]') ? m.id))
  order by m.created_at limit 25 for update skip locked
 ), updated as (update public.listing_media m set deleting=true from candidates c where m.tenant_id=p_tenant and m.id=c.id returning m.id)
 select coalesce(jsonb_agg(id),'[]') into ids from updated;
 insert into public.audit_logs(tenant_id,actor_id,action,entity) values(p_tenant,p_actor,'listing_media_cleanup_claimed','count:'||jsonb_array_length(ids)::text);
 return ids;
end $$;
revoke all on function public.claim_listing_media_cleanup(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.claim_listing_media_cleanup(uuid,uuid,text) to service_role;
alter function public.accept_mass_listing_row(uuid,uuid,uuid,integer,text,uuid,jsonb,uuid) rename to accept_mass_listing_row_before_lifecycle;
revoke all on function public.accept_mass_listing_row_before_lifecycle(uuid,uuid,uuid,integer,text,uuid,jsonb,uuid) from public,anon,authenticated;
create function public.accept_mass_listing_row(p_actor uuid,p_tenant uuid,p_job uuid,p_row integer,p_hash text,p_draft uuid,p_data jsonb,p_definition uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare state text;
begin
 if not private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 select status into strict state from public.listing_bulk_jobs where tenant_id=p_tenant and id=p_job for update;
 if state='cancelled' then raise exception 'Intake abandoned';end if;
 return public.accept_mass_listing_row_before_lifecycle(p_actor,p_tenant,p_job,p_row,p_hash,p_draft,p_data,p_definition);
end $$;
revoke all on function public.accept_mass_listing_row(uuid,uuid,uuid,integer,text,uuid,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.accept_mass_listing_row(uuid,uuid,uuid,integer,text,uuid,jsonb,uuid) to service_role;
commit;
