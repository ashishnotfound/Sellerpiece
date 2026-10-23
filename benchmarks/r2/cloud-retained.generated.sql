begin;
create function sellerpiece_r2_lab.benchmark_retained(p_count int,p_mode text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare s jsonb; start_at timestamptz; initial_ms numeric; repeat_ms numeric; changed_ms numeric; before_ctids jsonb; changed_rows int; bytes bigint;
begin
 if p_count not between 1 and 5000 or p_mode not in ('baseline','optimized') then raise exception 'Unsupported benchmark'; end if;
 truncate sellerpiece_r2_lab.automation_state,sellerpiece_r2_lab.audit_logs,
 sellerpiece_r2_lab.repricing_rules,sellerpiece_r2_lab.repricing_assignments,sellerpiece_r2_lab.competitor_observations,
 sellerpiece_r2_lab.repricing_events,sellerpiece_r2_lab.price_history,sellerpiece_r2_lab.ad_keywords,
 sellerpiece_r2_lab.managed_campaigns,sellerpiece_r2_lab.ad_groups,sellerpiece_r2_lab.ad_targets,
 sellerpiece_r2_lab.search_term_performance,sellerpiece_r2_lab.ppc_automation_rules,
 sellerpiece_r2_lab.automation_execution_logs,sellerpiece_r2_lab.seller_approvals;
 select jsonb_build_object('revision',1,'rules',jsonb_build_array(jsonb_build_object('id','shared','strategy','Match lowest')),
 'assignments',jsonb_agg(jsonb_build_object('productId','sku-'||i,'enabled',true)),
 'observations',(select jsonb_agg(jsonb_build_object('id','offer-'||j||'-'||h,'ownPrice',10000,'evidence',repeat(md5(j::text),32))) from generate_series(1,p_count) j cross join generate_series(1,3) h),
 'models',jsonb_agg(jsonb_build_object('productId','sku-'||i,'synthetic',true,'evidence',repeat(md5((i+1)::text),64))),
 'proposals',jsonb_agg(jsonb_build_object('id','decision-'||i,'status','Recommended','synthetic',true,'explanation',repeat(md5((i+2)::text),32))),
 'executions',(select jsonb_agg(jsonb_build_object('id','event-'||j||'-'||h,'module','repricer','action','price','status','Applied (simulation)','context',repeat(md5(j::text),8))) from generate_series(1,p_count) j cross join generate_series(1,3) h))
 into s from generate_series(1,p_count) i;
 bytes:=octet_length(s::text);
 start_at:=clock_timestamp();
 if p_mode='baseline' then perform sellerpiece_r2_lab.save_baseline('11111111-1111-4111-8111-111111111111',0,s,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
 else perform sellerpiece_r2_lab.save_optimized('11111111-1111-4111-8111-111111111111',0,s,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'); end if;
 initial_ms:=extract(epoch from clock_timestamp()-start_at)*1000;
 select jsonb_object_agg(id,ctid::text) into before_ctids from sellerpiece_r2_lab.repricing_assignments;
 s:=jsonb_set(s,'{revision}','2'); start_at:=clock_timestamp();
 if p_mode='baseline' then perform sellerpiece_r2_lab.save_baseline('11111111-1111-4111-8111-111111111111',1,s,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
 else perform sellerpiece_r2_lab.save_optimized('11111111-1111-4111-8111-111111111111',1,s,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'); end if;
 repeat_ms:=extract(epoch from clock_timestamp()-start_at)*1000;
 select count(*) into changed_rows from sellerpiece_r2_lab.repricing_assignments where ctid::text is distinct from before_ctids->>id;
 s:=jsonb_set(jsonb_set(s,'{revision}','3'),'{assignments,0,enabled}','false'); start_at:=clock_timestamp();
 if p_mode='baseline' then perform sellerpiece_r2_lab.save_baseline('11111111-1111-4111-8111-111111111111',2,s,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
 else perform sellerpiece_r2_lab.save_optimized('11111111-1111-4111-8111-111111111111',2,s,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'); end if;
 changed_ms:=extract(epoch from clock_timestamp()-start_at)*1000;
 if (select data from sellerpiece_r2_lab.automation_state) is distinct from s then raise exception 'Canonical state mismatch';end if;
 if (select count(*) from sellerpiece_r2_lab.repricing_assignments)<>p_count or (select count(*) from sellerpiece_r2_lab.competitor_observations)<>3*p_count then raise exception 'Projection count mismatch'; end if;
 return jsonb_build_object('count',p_count,'retained_versions',3,'retained_observations',3*p_count,'retained_executions',3*p_count,'mode',p_mode,'initial_ms',initial_ms,'unchanged_ms',repeat_ms,'one_edit_ms',changed_ms,'unchanged_assignment_rewrites',changed_rows,'canonical_bytes',bytes,'history_preserved',(select count(*)=3*p_count from sellerpiece_r2_lab.price_history));
end $$;
revoke all on function sellerpiece_r2_lab.benchmark_retained(int,text) from public,anon,authenticated;
grant execute on function sellerpiece_r2_lab.benchmark_retained(int,text) to service_role;
commit;
