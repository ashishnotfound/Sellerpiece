begin;

-- Storage metadata is managed by Supabase. This creates only the application
-- bucket and its access policy; object bytes are written through Storage API.
insert into storage.buckets
  (id, name, public, file_size_limit, allowed_mime_types)
values
  ('sellerpiece-listing-media', 'sellerpiece-listing-media', false, 5242880,
   array['image/png', 'image/jpeg'])
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from storage.buckets
    where id = 'sellerpiece-listing-media'
      and name = id
      and public = false
      and file_size_limit = 5242880
      and allowed_mime_types @> array['image/png', 'image/jpeg']
      and allowed_mime_types <@ array['image/png', 'image/jpeg']
  ) then
    raise exception 'Listing media bucket configuration conflicts with required private limits';
  end if;
end $$;

-- Server-side uploads/downloads use the service role. Direct authenticated
-- downloads require current membership. Do not permit signing or listing:
-- signed URLs can outlive a later membership or session revocation.
drop policy if exists sellerpiece_listing_media_read on storage.objects;
create policy sellerpiece_listing_media_read on storage.objects
  for select to authenticated using (
    bucket_id = 'sellerpiece-listing-media'
    and storage.allow_only_operation('object.get_authenticated')
    and exists (
      select 1
      from public.listing_media image
      join public.memberships member on member.tenant_id = image.tenant_id
      join public.account_profiles account on account.user_id = member.user_id
      where name = image.tenant_id::text || '/' || image.id
        and member.user_id = (select auth.uid())
        and account.approval = 'approved'
        and image.ready and not image.deleting
        and (select private.active_seller_session())
    )
  );

commit;
