select
 (select count(*) from information_schema.tables where table_schema='public') as public_application_tables,
 (select count(*) from auth.users) as auth_users,
 (select count(*) from auth.users where email like 'r326-%@example.invalid') as r326_synthetic_auth_users,
 (select json_agg(nspname order by nspname) from pg_namespace where nspname like 'sellerpiece%' and nspname not like 'sellerpiece_r326%') as previous_experiment_schemas,
 (select count(*) from sellerpiece_r326_20261026.tenants) as r326_retained_tenants,
 (select count(*) from sellerpiece_r326_20261026.account_profiles) as r326_application_profiles,
 (select coalesce(json_agg(c.relname),'[]') from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='sellerpiece_r326_20261026' and c.relkind in ('r','p') and not c.relrowsecurity) as exposed_tables_without_rls,
 (select bool_and(not p.prosecdef and not has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='sellerpiece_r326_20261026' and (p.proname like 'automation_v3_%' or p.proname like 'automation_v325_%')) as r3_rpc_invoker_service_only;
