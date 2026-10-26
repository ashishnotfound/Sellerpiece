begin;
-- No storage ownership change: previous application can use the original full
-- snapshot; neither rollback touches normalized data, receipts or histories.
drop function public.automation_v3_details(uuid,uuid,text[]);
drop function public.automation_v3_bootstrap(uuid,uuid);
commit;
