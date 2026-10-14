begin;
-- Preserve historical events while keeping the editable profile projection in
-- sync with the canonical, writer-authorized automation state transaction.
create function public.prune_removed_repricing_profiles() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  delete from public.repricing_rules r where r.tenant_id=new.tenant_id
    and not exists(select 1 from jsonb_array_elements(coalesce(new.data->'rules','[]'::jsonb)) x where x->>'id'=r.id);
  return new;
end $$;
create trigger prune_removed_repricing_profiles after update of data on public.automation_state
for each row execute function public.prune_removed_repricing_profiles();
revoke execute on function public.prune_removed_repricing_profiles() from public,anon,authenticated;
grant execute on function public.prune_removed_repricing_profiles() to service_role;
commit;
