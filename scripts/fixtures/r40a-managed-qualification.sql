-- Dev B only. Synthetic SQL qualification; not an Auth/email or live SP-API test.
-- All synthetic records and admission entries roll back in the inner subtransaction.
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); ta uuid; tb uuid; j uuid; lease_id uuid; replacement uuid; r jsonb;
begin
 begin
  insert into private.staging_allowed_emails(email) values('r40a-'||a||'@example.invalid'),('r40a-'||b||'@example.invalid');
  insert into auth.users(id,email,email_confirmed_at) values(a,'r40a-'||a||'@example.invalid',now()),(b,'r40a-'||b||'@example.invalid',now());
  select default_workspace into ta from public.account_profiles where user_id=a;
  select default_workspace into tb from public.account_profiles where user_id=b;
  update public.account_profiles set approval='approved' where user_id in(a,b);
  insert into public.products(tenant_id,id,marketplace,currency,data) values(ta,'IN:r40','IN','INR','{"id":"IN:r40","sku":"r40","asin":"B000000001","name":"A","price":400,"cost":250,"stock":10,"inbound":2,"tags":["protected"],"group":"keep","marketplace":"IN","currency":"INR"}'),(tb,'IN:r40','IN','INR','{"name":"B remains separate"}');
  begin perform public.r40_amazon_read(ta,b,'start'); raise exception 'Foreign owner accepted'; exception when others then if sqlerrm<>'Configured owner access required' then raise; end if; end;
  r:=public.r40_amazon_read(ta,a,'start',null,null,'{"sellerId":"OWNERSELLER","marketplace":"IN","start":"2026-10-01","end":"2026-10-27"}'); j:=(r->>'id')::uuid;
  begin perform public.r40_amazon_read(ta,a,'start',null,null,'{"sellerId":"OWNERSELLER","marketplace":"IN","start":"2026-10-01","end":"2026-10-27"}'); raise exception 'Concurrent start accepted'; exception when unique_violation then null; end;
  r:=public.r40_amazon_read(ta,a,'claim',j);lease_id:=(r->>'lease')::uuid;
  if not (public.r40_amazon_read(ta,a,'claim',j)->>'waiting')::boolean then raise exception 'Lease overlap'; end if;
  begin perform public.r40_amazon_read(ta,a,'commit',j,gen_random_uuid(),'{}');raise exception 'Foreign lease accepted';exception when others then if sqlerrm<>'Import lease lost' then raise;end if;end;
  begin perform public.r40_amazon_read(ta,a,'commit',j,lease_id,'{"phase":"inventory","products":[{"id":"IN:rollback","sku":"rollback","name":"Rollback"}],"events":[{"marketplace":"US","currency":"USD","source":"amazon-finances"}]}');raise exception 'Invalid financial page accepted';exception when others then if sqlerrm<>'Financial binding mismatch' then raise;end if;end;
  if exists(select 1 from public.products where tenant_id=ta and id='IN:rollback') then raise exception 'Atomic import rollback failed';end if;
  perform public.r40_amazon_read(ta,a,'commit',j,lease_id,'{"phase":"inventory","nextToken":null,"products":[{"id":"IN:r40","sku":"r40","price":500,"cost":0,"tags":[],"group":"overwrite"}],"raw":[{"id":"test-page","provider":"r40-listings","data":{"source":"synthetic-sql-only"}}],"intervalMs":0}');
  if (select data->>'cost' from public.products where tenant_id=ta and id='IN:r40')<>'250' or (select data->'tags' from public.products where tenant_id=ta and id='IN:r40')<>'["protected"]'::jsonb then raise exception 'Configured safeguards overwritten'; end if;
  if (select data->>'name' from public.products where tenant_id=tb and id='IN:r40')<>'B remains separate' then raise exception 'Tenant isolation failed'; end if;
  r:=public.r40_amazon_read(ta,a,'claim',j);lease_id:=(r->>'lease')::uuid;
  update private.amazon_read_runs set lease_until=now()-interval '1 minute' where id=j;
  r:=public.r40_amazon_read(ta,a,'claim',j);replacement:=(r->>'lease')::uuid;
  if replacement=lease_id then raise exception 'Recovery did not fence old lease'; end if;
  begin perform public.r40_amazon_read(ta,a,'commit',j,lease_id,'{}');raise exception 'Expired writer accepted';exception when others then if sqlerrm<>'Import lease lost' then raise;end if;end;
  perform public.r40_amazon_read(ta,a,'retry',j,replacement,'{"retryAfterMs":180000}');
  if not (public.r40_amazon_read(ta,a,'claim',j)->>'waiting')::boolean then raise exception 'Persisted rate gate bypassed';end if;
  if has_function_privilege('authenticated','public.r40_amazon_read(uuid,uuid,text,uuid,uuid,jsonb)','EXECUTE') or has_table_privilege('authenticated','private.amazon_read_runs','SELECT') then raise exception 'Browser privileged access';end if;
  raise exception using errcode='Z4000',message='Synthetic qualification complete; roll back';
 exception when sqlstate 'Z4000' then null;
 end;
end $$;
select jsonb_build_object('qualification','r40a-managed-synthetic-sql','passed',true,'retainedSyntheticRecords',0,'liveAmazonVerified',false,'ownerEmailAcceptanceVerified',false) as result;
