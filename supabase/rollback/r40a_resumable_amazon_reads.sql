begin;
-- Drain/cancel every R4.0A import first; retain all imported application data and receipts.
do $$begin if exists(select 1 from private.amazon_read_runs r join public.sync_jobs j on j.id=r.id where j.status in ('queued','running')) then raise exception 'Drain R4.0A read imports before rollback'; end if; end$$;
drop function public.r40_amazon_read(uuid,uuid,text,uuid,uuid,jsonb);
drop table private.amazon_read_runs;
commit;
