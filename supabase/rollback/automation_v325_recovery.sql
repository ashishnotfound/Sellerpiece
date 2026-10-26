begin;
-- Deploy an application which no longer calls the recovery API first. Resolve
-- pending operations through the API; never discard them or their cancellation fences.
do $$ begin
 if exists(select 1 from public.automation_v325_operations where state='pending' and expires_at>clock_timestamp()) then
  raise exception 'Resolve pending recovery operations before API rollback';
 end if;
end $$;
drop function public.automation_v325_prepare(uuid,uuid,uuid,jsonb,boolean);
drop function public.automation_v325_pending(uuid,uuid);
drop function public.automation_v325_cancel(uuid,uuid,uuid);
drop function public.automation_v325_operation(uuid,uuid,uuid,boolean);
-- Intentionally retain operations and the receipt guard. Old delayed requests
-- must still fail atomically after cancellation/expiry. No business data removed.
commit;
