begin;
-- Retain identity/result references when bounded operational metadata expires.
-- Distinct hash prefixes cannot match generic automation action replay hashes.
alter table sellerpiece_r33_20261027.recommendation_job_policy add column max_archive integer not null default 10000 check(max_archive between 20 and 10000);
alter function sellerpiece_r33_20261027.recommendation_job_submit(uuid,uuid,uuid,text[],text) rename to recommendation_job_submit_current;
alter function sellerpiece_r33_20261027.recommendation_job_submit_current(uuid,uuid,uuid,text[],text) set schema sellerpiece_r33_20261027_private;
alter function sellerpiece_r33_20261027.recommendation_job_status(uuid,uuid,uuid) rename to recommendation_job_status_current;
alter function sellerpiece_r33_20261027.recommendation_job_status_current(uuid,uuid,uuid) set schema sellerpiece_r33_20261027_private;
alter function sellerpiece_r33_20261027.recommendation_job_results(uuid,uuid,uuid,integer) rename to recommendation_job_results_current;
alter function sellerpiece_r33_20261027.recommendation_job_results_current(uuid,uuid,uuid,integer) set schema sellerpiece_r33_20261027_private;
create function sellerpiece_r33_20261027_private.recommendation_job_digest(p_actor uuid,p_products text[]) returns text language sql immutable security invoker set search_path='' as $$
 select encode(sha256(convert_to(jsonb_build_object('actor',p_actor,'semantics','independent_batches','products',(select jsonb_agg(x order by x) from unnest(p_products) x))::text,'UTF8')),'hex')
$$;
create function sellerpiece_r33_20261027_private.recommendation_job_retained(p_tenant uuid,p_actor uuid,p_id uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare receipt jsonb;
begin
 perform sellerpiece_r33_20261027_private.automation_v3_authorize(p_tenant,p_actor,false);
 select response into receipt from sellerpiece_r33_20261027.automation_v3_receipts where tenant_id=p_tenant and id=p_id and response->>'kind'='r33_terminal' and intent_hash like 'r33:terminal:%';
 if not found then raise exception 'Job unavailable';end if;
 return receipt;
end $$;
create function sellerpiece_r33_20261027.recommendation_job_status(p_tenant uuid,p_actor uuid,p_id uuid default null) returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 perform sellerpiece_r33_20261027_private.automation_v3_authorize(p_tenant,p_actor,false);
 if p_id is null or exists(select 1 from sellerpiece_r33_20261027.recommendation_jobs where tenant_id=p_tenant and id=p_id) then return sellerpiece_r33_20261027_private.recommendation_job_status_current(p_tenant,p_actor,p_id);end if;
 return sellerpiece_r33_20261027_private.recommendation_job_retained(p_tenant,p_actor,p_id)->'progress';
end $$;
create function sellerpiece_r33_20261027.recommendation_job_submit(p_tenant uuid,p_actor uuid,p_key uuid,p_products text[],p_semantics text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare registration sellerpiece_r33_20261027.automation_v3_receipts;receipt jsonb;
begin
 perform sellerpiece_r33_20261027_private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 if p_semantics is distinct from 'independent_batches' then raise exception 'Invalid job semantics';end if;
 -- Existing operational rows keep their strict original actor/selection checks.
 if exists(select 1 from sellerpiece_r33_20261027.recommendation_jobs where tenant_id=p_tenant and idempotency_key=p_key) then return sellerpiece_r33_20261027_private.recommendation_job_submit_current(p_tenant,p_actor,p_key,p_products,p_semantics);end if;
 select * into registration from sellerpiece_r33_20261027.automation_v3_receipts where tenant_id=p_tenant and id=p_key;
 if found then
 if registration.response->>'kind' is distinct from 'r33_submission' or registration.intent_hash is distinct from 'r33:submission:'||sellerpiece_r33_20261027_private.recommendation_job_digest(p_actor,p_products) then raise exception 'Job idempotency intent changed';end if;
 receipt:=sellerpiece_r33_20261027_private.recommendation_job_retained(p_tenant,p_actor,(registration.response->>'jobId')::uuid);
 return receipt->'progress';end if;
 return sellerpiece_r33_20261027_private.recommendation_job_submit_current(p_tenant,p_actor,p_key,p_products,p_semantics);
end $$;
create function sellerpiece_r33_20261027.recommendation_job_results(p_tenant uuid,p_actor uuid,p_id uuid,p_checkpoint integer default 0) returns jsonb language plpgsql security invoker set search_path='' as $$
declare archived jsonb;events jsonb;receipt jsonb;
begin
 perform sellerpiece_r33_20261027_private.automation_v3_authorize(p_tenant,p_actor,false);
 if exists(select 1 from sellerpiece_r33_20261027.recommendation_jobs where tenant_id=p_tenant and id=p_id) then return sellerpiece_r33_20261027_private.recommendation_job_results_current(p_tenant,p_actor,p_id,p_checkpoint);end if;
 archived:=sellerpiece_r33_20261027_private.recommendation_job_retained(p_tenant,p_actor,p_id);events:=archived->'checkpoints';
 if p_checkpoint is null or p_checkpoint<0 or p_checkpoint>=jsonb_array_length(events) then raise exception 'Checkpoint unavailable';end if;
 select response into strict receipt from sellerpiece_r33_20261027.automation_v3_receipts where tenant_id=p_tenant and id=(events->>p_checkpoint)::uuid;
 return jsonb_build_object('id',p_id,'checkpoint',p_checkpoint,'totalCheckpoints',jsonb_array_length(events),'receipt',receipt);
end $$;
create or replace function sellerpiece_r33_20261027.recommendation_job_prune(p_tenant uuid,p_actor uuid) returns integer language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare j sellerpiece_r33_20261027.recommendation_jobs;ids text[];digest text;summary jsonb;registration jsonb;n integer:=0;
begin
 perform sellerpiece_r33_20261027_private.automation_v3_authorize(p_tenant,p_actor,true);
 perform pg_advisory_xact_lock(hashtextextended('sellerpiece:automation-v3:'||p_tenant,0));
 for j in select * from sellerpiece_r33_20261027.recommendation_jobs where tenant_id=p_tenant and state in ('completed','cancelled','failed') and updated_at<clock_timestamp()-interval '30 days' order by updated_at,id limit 100 for update loop
 if (select count(*) from sellerpiece_r33_20261027.automation_v3_receipts where tenant_id=p_tenant and intent_hash like 'r33:submission:%')>=(select max_archive from sellerpiece_r33_20261027.recommendation_job_policy) then raise exception 'Job archive capacity exceeded';end if;
 select array_agg(x->>'productId' order by x->>'productId') into ids from jsonb_array_elements(j.selection) x;
 digest:=sellerpiece_r33_20261027_private.recommendation_job_digest(j.actor_id,ids);
 registration:=jsonb_build_object('kind','r33_submission','jobId',j.id);
 summary:=jsonb_build_object('kind','r33_terminal','progress',sellerpiece_r33_20261027_private.recommendation_job_view(j),'checkpoints',to_jsonb(j.checkpoint_events));
 -- Incompatible pre-existing event identities abort the whole bounded prune.
 if exists(select 1 from sellerpiece_r33_20261027.automation_v3_receipts where tenant_id=p_tenant and id in (j.idempotency_key,j.id)) or j.id=j.idempotency_key then raise exception 'Job receipt identity unavailable';end if;
 insert into sellerpiece_r33_20261027.automation_v3_receipts(tenant_id,id,intent_hash,response) values(p_tenant,j.idempotency_key,'r33:submission:'||digest,registration),(p_tenant,j.id,'r33:terminal:'||digest,summary);
 delete from sellerpiece_r33_20261027.recommendation_jobs where tenant_id=p_tenant and id=j.id;
 n:=n+1;
 end loop;return n;
end $$;
revoke all on function sellerpiece_r33_20261027_private.recommendation_job_digest(uuid,text[]),sellerpiece_r33_20261027_private.recommendation_job_retained(uuid,uuid,uuid),sellerpiece_r33_20261027.recommendation_job_submit(uuid,uuid,uuid,text[],text),sellerpiece_r33_20261027.recommendation_job_status(uuid,uuid,uuid),sellerpiece_r33_20261027.recommendation_job_results(uuid,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function sellerpiece_r33_20261027_private.recommendation_job_digest(uuid,text[]),sellerpiece_r33_20261027_private.recommendation_job_retained(uuid,uuid,uuid),sellerpiece_r33_20261027.recommendation_job_submit(uuid,uuid,uuid,text[],text),sellerpiece_r33_20261027.recommendation_job_status(uuid,uuid,uuid),sellerpiece_r33_20261027.recommendation_job_results(uuid,uuid,uuid,integer) to service_role;
commit;
