-- Dev B only. Synthetic persistence qualification; no Amazon request or inbox test.
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); ta uuid; tb uuid; j uuid; lease_id uuid; before_fbm jsonb; saved jsonb;
begin
 begin
  insert into private.staging_allowed_emails(email) values('r40a-inventory-'||a||'@example.invalid'),('r40a-inventory-'||b||'@example.invalid');
  insert into auth.users(id,email,email_confirmed_at) values(a,'r40a-inventory-'||a||'@example.invalid',now()),(b,'r40a-inventory-'||b||'@example.invalid',now());
  select default_workspace into ta from public.account_profiles where user_id=a;
  select default_workspace into tb from public.account_profiles where user_id=b;
  update public.account_profiles set approval='approved' where user_id in(a,b);
  insert into public.products(tenant_id,id,marketplace,currency,data) values(ta,'IN:merchant','IN','INR','{"id":"IN:merchant","sku":"merchant","asin":"B000000001","stock":42,"inbound":8,"cost":250,"tags":["protected"]}'),(tb,'IN:merchant','IN','INR','{"stock":99,"inbound":4}');
  j:=(public.r40_amazon_read(ta,a,'start',null,null,'{"sellerId":"OWNERSELLER","marketplace":"IN","start":"2026-10-01","end":"2026-10-27"}')->>'id')::uuid;
  lease_id:=(public.r40_amazon_read(ta,a,'claim',j)->>'lease')::uuid;
  perform public.r40_amazon_read(ta,a,'commit',j,lease_id,'{"phase":"inventory","products":[{"id":"IN:merchant","sku":"merchant","amazonFbm":{"quantity":17,"source":"listings-fulfillmentAvailability","channel":"DEFAULT","sellerId":"OWNERSELLER","marketplace":"IN","marketplaceId":"A21TJRUUN4KGV","sku":"merchant","observedAt":"2026-10-29T00:00:00Z","requestId":"synthetic-fbm"}}],"intervalMs":0}');
  select data->'amazonFbm' into before_fbm from public.products where tenant_id=ta and id='IN:merchant';
  lease_id:=(public.r40_amazon_read(ta,a,'claim',j)->>'lease')::uuid;
  perform public.r40_amazon_read(ta,a,'commit',j,lease_id,'{"phase":"inventory","nextToken":"fba-page-2","products":[{"id":"IN:merchant","sku":"merchant","existingOnly":true,"amazonFba":{"quantity":0,"source":"fba-inventory","observedAt":"2026-10-29T00:01:00Z","requestId":"synthetic-fba"},"amazonFbaInbound":{"quantity":5}}],"intervalMs":0}');
  lease_id:=(public.r40_amazon_read(ta,a,'claim',j)->>'lease')::uuid;
  -- A later source response omits quantity. Its patch must omit observations.
  perform public.r40_amazon_read(ta,a,'commit',j,lease_id,'{"phase":"orders","products":[{"id":"IN:merchant","sku":"merchant","amazonObservedAt":"2026-10-29T00:02:00Z"}],"intervalMs":0}');
  select data into saved from public.products where tenant_id=ta and id='IN:merchant';
  if saved->'amazonFbm' is distinct from before_fbm or saved->'amazonFba'->>'quantity'<>'0' or saved->'amazonFbaInbound'->>'quantity'<>'5' or saved->>'stock'<>'42' or saved->>'inbound'<>'8' or saved->>'cost'<>'250' or saved->'tags'<>'["protected"]' then raise exception 'Source preservation failed'; end if;
  if (select data from public.products where tenant_id=tb and id='IN:merchant') is distinct from '{"stock":99,"inbound":4}'::jsonb then raise exception 'Foreign tenant changed'; end if;
  update public.products set data=data||'{"amazonMissing":["stock","inbound","cost"]}'::jsonb where tenant_id=ta and id='IN:merchant';
  perform public.store_product_configuration(ta,'IN:merchant','{"stock":0,"inbound":8}','2026-10-29',a);
  select data into saved from public.products where tenant_id=ta and id='IN:merchant';
  if saved->'amazonMissing'<>'["cost"]' or saved->>'stock'<>'0' or saved->'amazonFbm' is distinct from before_fbm or saved->>'cost'<>'250' then raise exception 'Manual availability or snapshot preservation failed';end if;
  if has_function_privilege('authenticated','public.store_product_configuration(uuid,text,jsonb,date,uuid)','EXECUTE') then raise exception 'Browser configuration grant widened';end if;
  begin perform public.r40_amazon_read(ta,b,'claim',j);raise exception 'Foreign owner accepted';exception when others then if sqlerrm<>'Configured owner access required' then raise;end if;end;
  raise exception using errcode='Z4002',message='Synthetic inventory qualification complete; roll back';
 exception when sqlstate 'Z4002' then null;
 end;
end $$;
select jsonb_build_object('qualification','r40a-source-inventory-synthetic-sql','passed',true,'liveAmazonVerified',false,'retainedQualificationUsers',(select count(*) from auth.users where email like 'r40a-inventory-%@example.invalid')) result;
