select jsonb_build_object(
 'schema','sellerpiece_r335_20261027',
 'jobs',(select coalesce(jsonb_object_agg(state,n),'{}') from (select state,count(*) n from sellerpiece_r335_20261027.recommendation_jobs group by state) x),
 'tenants',(select count(distinct tenant_id) from sellerpiece_r335_20261027.automation_v3_control),
 'retainedSubmissions',(select count(*) from sellerpiece_r335_20261027.automation_v3_receipts where intent_hash like 'r33:submission:%'),
 'retainedTerminals',(select count(*) from sellerpiece_r335_20261027.automation_v3_receipts where intent_hash like 'r33:terminal:%'),
 'jobRls',(select relrowsecurity from pg_class where oid='sellerpiece_r335_20261027.recommendation_jobs'::regclass),
 'authenticatedCanSubmit',has_function_privilege('authenticated','sellerpiece_r335_20261027.recommendation_job_submit(uuid,uuid,uuid,text[],text)','EXECUTE'),
 'workerCanReadJobs',has_table_privilege('sellerpiece_recommendation_worker','sellerpiece_r335_20261027.recommendation_jobs','SELECT')
) as qualification;
