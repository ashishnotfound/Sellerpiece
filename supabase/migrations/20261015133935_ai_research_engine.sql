begin;
create table private.ai_policy(id boolean primary key default true check(id),enabled boolean not null default false,daily_cost_micro bigint not null default 100000 check(daily_cost_micro between 0 and 100000000),test_cost_micro bigint not null default 10000 check(test_cost_micro between 0 and 1000000),test_requests integer not null default 3 check(test_requests between 0 and 30),updated_at timestamptz not null default now());
insert into private.ai_policy(id) values(true);
create table private.ai_workspace_limits(tenant_id uuid primary key references public.tenants(id),enabled boolean not null default false,daily_requests integer not null check(daily_requests between 1 and 10000),daily_tokens integer not null check(daily_tokens between 1 and 100000000),daily_cost_micro bigint not null check(daily_cost_micro between 1 and 100000000),concurrency integer not null check(concurrency between 1 and 5),updated_at timestamptz not null default now());
create table private.ai_provider_state(provider text primary key check(provider in ('nvidia','groq')),failures integer not null default 0,cooldown_until timestamptz,model text,checked_at timestamptz,last_category text,last_latency_ms integer);
create table private.ai_requests(
 id uuid primary key,tenant_id uuid references public.tenants(id),actor_id uuid not null references public.account_profiles(user_id),provider text not null check(provider in ('nvidia','groq')),model text not null,task text not null,
 content_hash text not null check(length(content_hash)=64),prompt_version text not null,status text not null check(status in ('reserved','sending','succeeded','failed','uncertain')),
 input_reserved integer not null check(input_reserved>=0),output_reserved integer not null check(output_reserved>=0),cost_reserved_micro bigint not null check(cost_reserved_micro>=0),provider_config_at timestamptz not null,input_price numeric not null default 0,output_price numeric not null default 0,charged_tokens integer not null,cost_charged_micro bigint not null,
 input_tokens integer,output_tokens integer,latency_ms integer,error_category text,result jsonb,created_at timestamptz not null default now(),sent_at timestamptz,finished_at timestamptz,expires_at timestamptz not null default now()+interval '90 seconds',check(result is null or octet_length(result::text)<=131072)
);
create index ai_requests_tenant_time on private.ai_requests(tenant_id,created_at desc,id);
create index ai_requests_provider_time on private.ai_requests(provider,created_at desc);
create index ai_requests_actor on private.ai_requests(actor_id,created_at desc);
create index ai_requests_cache on private.ai_requests(tenant_id,provider,model,content_hash,created_at desc) where status='succeeded';
create index ai_requests_pending on private.ai_requests(expires_at) where status in ('reserved','sending');
do $$declare t text;begin foreach t in array array['ai_policy','ai_workspace_limits','ai_provider_state','ai_requests'] loop
 execute format('alter table private.%I enable row level security',t);execute format('revoke all on private.%I from public,anon,authenticated',t);execute format('grant all on private.%I to service_role',t);execute format('create policy service_access on private.%I to service_role using(true) with check(true)',t);
end loop;end $$;

create table public.research_products(tenant_id uuid not null references public.tenants(id),id uuid not null,revision bigint not null default 1,name text not null,marketplace text not null check(marketplace in ('IN','US')),data jsonb not null,tags text[] not null default '{}',archived boolean not null default false,updated_at timestamptz not null default now(),primary key(tenant_id,id),check(octet_length(data::text)<=32768),check(cardinality(tags)<=20));
create table public.research_groups(tenant_id uuid not null references public.tenants(id),id uuid not null default gen_random_uuid(),name text not null,tags text[] not null default '{}',updated_at timestamptz not null default now(),primary key(tenant_id,id),unique(tenant_id,name),check(length(name) between 1 and 100));
create table public.research_sessions(tenant_id uuid not null references public.tenants(id),id uuid not null,product_id uuid,task text not null check(task in ('keywords','vision')),input_data jsonb not null,result_data jsonb not null,model text not null,prompt_version text not null,archived boolean not null default false,updated_at timestamptz not null default now(),primary key(tenant_id,id),foreign key(tenant_id,product_id) references public.research_products(tenant_id,id),check(octet_length(input_data::text)<=32768),check(octet_length(result_data::text)<=131072));
create table public.research_keywords(tenant_id uuid not null references public.tenants(id),id uuid not null default gen_random_uuid(),session_id uuid,group_id uuid,phrase text not null,normalized text generated always as(lower(btrim(phrase))) stored,kind text not null default 'secondary' check(kind in ('primary','secondary','long_tail')),intent text not null default '',explanation text not null default '',evidence jsonb not null default '[]',decision text not null default 'suggested' check(decision in ('suggested','approved','rejected')),tags text[] not null default '{}',updated_at timestamptz not null default now(),primary key(tenant_id,id),foreign key(tenant_id,session_id) references public.research_sessions(tenant_id,id) on delete cascade,foreign key(tenant_id,group_id) references public.research_groups(tenant_id,id),unique nulls not distinct(tenant_id,session_id,normalized),check(length(phrase) between 1 and 120),check(cardinality(tags)<=20));
create table public.research_history(tenant_id uuid not null references public.tenants(id),id uuid not null default gen_random_uuid(),actor_id uuid not null references public.account_profiles(user_id),action text not null,target_id uuid not null,details jsonb not null default '{}',created_at timestamptz not null default now(),primary key(tenant_id,id),check(octet_length(details::text)<=2000));
do $$declare t text;begin foreach t in array array['research_products','research_groups','research_sessions','research_keywords','research_history'] loop
 execute format('alter table public.%I enable row level security',t);execute format('grant select on public.%I to authenticated',t);execute format('revoke insert,update,delete on public.%I from anon,authenticated',t);execute format('grant all on public.%I to service_role',t);
 execute format('create policy tenant_read on public.%I for select to authenticated using(private.active_seller_session() and exists(select 1 from public.memberships m join public.account_profiles a on a.user_id=m.user_id where m.tenant_id=%I.tenant_id and m.user_id=(select auth.uid()) and a.approval=''approved''))',t,t);
 execute format('create index %I on public.%I(tenant_id,%I desc,id)',t||'_page',t,case when t='research_history' then 'created_at' else 'updated_at' end);
end loop;end $$;
create index research_keywords_decision on public.research_keywords(tenant_id,decision,updated_at desc);
create index research_keywords_session on public.research_keywords(tenant_id,session_id);
create index research_keywords_group on public.research_keywords(tenant_id,group_id);
create index research_sessions_product on public.research_sessions(tenant_id,product_id);
create index research_history_actor on public.research_history(actor_id,created_at desc);
alter table public.research_keywords add column origin text not null default 'ai_suggestion' check(origin in ('ai_suggestion','seller_supplied','seller_edited'));

-- Credential configuration stays exclusively in the existing private.platform_providers table.
create function public.ai_configuration(p_actor uuid,p_tenant uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$begin
 if (p_tenant is null and not private.platform_owner(p_actor)) or (p_tenant is not null and not private.listing_writer(p_actor,p_tenant)) then raise exception 'AI authorization required';end if;
 return jsonb_build_object('policy',(select to_jsonb(p) from private.ai_policy p),'limits',(select to_jsonb(l) from private.ai_workspace_limits l where tenant_id=p_tenant),'providers',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'settings',p.settings,'ciphertext',p.ciphertext,'keyId',p.key_id,'updatedAt',p.updated_at,'state',to_jsonb(s))),'[]') from private.platform_providers p left join private.ai_provider_state s on s.provider=p.id));
end $$;
create function public.ai_set_limits(p_actor uuid,p_tenant uuid,p_data jsonb) returns void language plpgsql security definer set search_path='' as $$begin
 if not private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;
 if p_tenant is null then update private.ai_policy set enabled=(p_data->>'enabled')::boolean,daily_cost_micro=(p_data->>'dailyCostMicro')::bigint,test_cost_micro=(p_data->>'testCostMicro')::bigint,test_requests=(p_data->>'testRequests')::integer,updated_at=now();
 else insert into private.ai_workspace_limits(tenant_id,enabled,daily_requests,daily_tokens,daily_cost_micro,concurrency) values(p_tenant,(p_data->>'enabled')::boolean,(p_data->>'dailyRequests')::integer,(p_data->>'dailyTokens')::integer,(p_data->>'dailyCostMicro')::bigint,(p_data->>'concurrency')::integer) on conflict(tenant_id) do update set enabled=excluded.enabled,daily_requests=excluded.daily_requests,daily_tokens=excluded.daily_tokens,daily_cost_micro=excluded.daily_cost_micro,concurrency=excluded.concurrency,updated_at=now();end if;
 insert into private.platform_admin_audit(actor_id,action,target,details) values(p_actor,'ai_limits',coalesce(p_tenant::text,'platform'),p_data);
end $$;
create function public.ai_reserve(p_actor uuid,p_tenant uuid,p_id uuid,p_provider text,p_model text,p_task text,p_hash text,p_prompt text,p_input integer,p_output integer,p_cost bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare r private.ai_requests;l private.ai_workspace_limits;policy private.ai_policy;settings jsonb;today timestamptz:=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';begin
 perform pg_advisory_xact_lock(81304531);
 if (p_tenant is null and (not private.platform_owner(p_actor) or p_task not in ('test_text','test_vision'))) or (p_tenant is not null and (not private.listing_writer(p_actor,p_tenant) or p_task not in ('keywords','vision','listing_copy','analysis','assistant'))) then raise exception 'AI authorization required';end if;
 update private.ai_requests set status='failed',charged_tokens=0,cost_charged_micro=0,error_category='expired_before_send',finished_at=now() where status='reserved' and expires_at<now();
 update private.ai_requests set status='uncertain',error_category='expired_after_send',finished_at=now() where status='sending' and expires_at<now();
 select * into r from private.ai_requests where id=p_id;
 if found then
  if r.actor_id<>p_actor or r.tenant_id is distinct from p_tenant or r.content_hash<>p_hash then raise exception 'Idempotency key belongs to another request';end if;
  return jsonb_build_object('kind',r.status,'requestId',r.id,'result',r.result,'category',r.error_category);
 end if;
 if p_tenant is not null then
  select * into r from private.ai_requests where tenant_id=p_tenant and provider=p_provider and model=p_model and task=p_task and content_hash=p_hash and prompt_version=p_prompt and (status in ('reserved','sending','uncertain') or (status='succeeded' and created_at>now()-interval '30 days')) order by created_at desc limit 1;
  if found then return jsonb_build_object('kind',case when r.status='succeeded' then 'cached' else r.status end,'requestId',r.id,'result',r.result);end if;
 end if;
 select * into policy from private.ai_policy;select p.settings into settings from private.platform_providers p where p.id=p_provider and p.ciphertext is not null;
 if not policy.enabled or settings is null or settings->>'model'<>p_model then raise exception 'AI is disabled or provider configuration changed';end if;
 if p_tenant is not null and coalesce((settings->>'enabled')::boolean,false)=false then raise exception 'Provider is disabled';end if;
 if settings->>'currency'<>'USD' or settings->>'estimatedInputPricePerMillion' is null or settings->>'estimatedOutputPricePerMillion' is null or coalesce(settings->>'pricingSource','')='' then raise exception 'Verified USD pricing must be configured before inference';end if;
 if p_input<1 or p_output<1 or p_input+p_output>131072 or p_cost<0 or p_output>coalesce((settings->>'maxRequestTokens')::integer,4096) then raise exception 'Invalid token reservation';end if;
 if p_cost<>ceil(p_input*(settings->>'estimatedInputPricePerMillion')::numeric+p_output*(settings->>'estimatedOutputPricePerMillion')::numeric)::bigint then raise exception 'Cost reservation does not match saved pricing';end if;
 if exists(select 1 from private.ai_provider_state s where provider=p_provider and cooldown_until>now()) then raise exception 'Provider circuit is cooling down';end if;
 if (select coalesce(sum(charged_tokens),0)+p_input+p_output from private.ai_requests where provider=p_provider and created_at>=today)>coalesce((settings->>'dailyTokenLimit')::integer,0) then raise exception 'Provider daily token quota exceeded';end if;
 if (select count(*) from private.ai_requests where provider=p_provider and status in ('reserved','sending'))>=2 then raise exception 'Provider concurrency limit reached';end if;
 if (select coalesce(sum(cost_charged_micro),0)+p_cost from private.ai_requests where created_at>=today)>policy.daily_cost_micro then raise exception 'Platform daily spending limit exceeded';end if;
 if p_tenant is null then
  if (select count(*) from private.ai_requests where tenant_id is null and created_at>=today)>=policy.test_requests or (select coalesce(sum(cost_charged_micro),0)+p_cost from private.ai_requests where tenant_id is null and created_at>=today)>policy.test_cost_micro then raise exception 'Owner test allowance exceeded';end if;
 else
  select * into l from private.ai_workspace_limits where tenant_id=p_tenant;
  if not found or not l.enabled then raise exception 'Workspace AI allowance is not enabled';end if;
  if (select count(*) from private.ai_requests where tenant_id=p_tenant and created_at>=today)>=l.daily_requests or (select coalesce(sum(charged_tokens),0)+p_input+p_output from private.ai_requests where tenant_id=p_tenant and created_at>=today)>l.daily_tokens or (select coalesce(sum(cost_charged_micro),0)+p_cost from private.ai_requests where tenant_id=p_tenant and created_at>=today)>l.daily_cost_micro then raise exception 'Workspace daily allowance exceeded';end if;
  if (select count(*) from private.ai_requests where tenant_id=p_tenant and status in ('reserved','sending'))>=l.concurrency then raise exception 'Workspace concurrency limit reached';end if;
 end if;
 insert into private.ai_requests(id,tenant_id,actor_id,provider,model,task,content_hash,prompt_version,status,input_reserved,output_reserved,cost_reserved_micro,provider_config_at,input_price,output_price,charged_tokens,cost_charged_micro) values(p_id,p_tenant,p_actor,p_provider,p_model,p_task,p_hash,p_prompt,'reserved',p_input,p_output,p_cost,(select updated_at from private.platform_providers where id=p_provider),(settings->>'estimatedInputPricePerMillion')::numeric,(settings->>'estimatedOutputPricePerMillion')::numeric,p_input+p_output,p_cost) returning * into r;
 return jsonb_build_object('kind','created','requestId',r.id);
end $$;
create function public.ai_mark_sent(p_actor uuid,p_id uuid) returns boolean language plpgsql security definer set search_path='' as $$begin
 update private.ai_requests r set status='sending',sent_at=now() where r.id=p_id and r.actor_id=p_actor and r.status='reserved' and r.expires_at>now() and (select enabled from private.ai_policy) and exists(select 1 from private.platform_providers p where p.id=r.provider and p.ciphertext is not null and p.settings->>'model'=r.model and p.updated_at=r.provider_config_at and (r.tenant_id is null or coalesce((p.settings->>'enabled')::boolean,false))) and ((r.tenant_id is null and private.platform_owner(p_actor)) or (private.listing_writer(p_actor,r.tenant_id) and exists(select 1 from private.ai_workspace_limits l where l.tenant_id=r.tenant_id and l.enabled)));return found;
end $$;
create function public.ai_finish(p_actor uuid,p_id uuid,p_status text,p_result jsonb,p_input integer,p_output integer,p_latency integer,p_category text,p_ambiguous boolean,p_retry integer default 0) returns void language plpgsql security definer set search_path='' as $$
declare r private.ai_requests;s jsonb;cost bigint;begin
 select * into strict r from private.ai_requests where id=p_id and actor_id=p_actor for update;
 if (p_status='succeeded' and p_result is null) or p_input<0 or p_output<0 or p_latency<0 or length(p_category)>80 then raise exception 'Invalid completion metadata';end if;
 if r.status not in ('sending','reserved') or p_status not in ('succeeded','failed') then raise exception 'AI request cannot be finalized';end if;
 select settings into s from private.platform_providers where id=r.provider;
 -- Unknown usage/outcomes keep the full conservative reservation; never invent observed usage.
 cost:=case when p_status='failed' and not p_ambiguous then 0 when p_input is not null and p_output is not null then ceil(p_input*r.input_price+p_output*r.output_price)::bigint else r.cost_reserved_micro end;
 update private.ai_requests set status=case when p_ambiguous then 'uncertain' else p_status end,result=case when p_status='succeeded' then p_result end,input_tokens=p_input,output_tokens=p_output,latency_ms=p_latency,error_category=p_category,finished_at=now(),charged_tokens=case when p_status='failed' and not p_ambiguous then 0 when p_input is not null and p_output is not null then p_input+p_output else r.charged_tokens end,cost_charged_micro=cost where id=p_id;
 insert into private.ai_provider_state(provider,failures,cooldown_until,last_category,last_latency_ms) values(r.provider,case when p_status='failed' then 1 else 0 end,case when p_category='rate_limited' then now()+make_interval(secs=>greatest(60,least(p_retry,3600))) end,p_category,p_latency)
 on conflict(provider) do update set failures=case when p_status='succeeded' then 0 else private.ai_provider_state.failures+1 end,cooldown_until=case when p_category='rate_limited' or (p_status='failed' and private.ai_provider_state.failures>=2) then now()+make_interval(secs=>greatest(60,least(p_retry,3600))) else private.ai_provider_state.cooldown_until end,last_category=p_category,last_latency_ms=p_latency;
end $$;

create function public.save_research_product(p_actor uuid,p_tenant uuid,p_id uuid,p_revision bigint,p_name text,p_market text,p_data jsonb,p_tags text[]) returns jsonb language plpgsql security invoker set search_path='' as $$declare r public.research_products;begin
 if not private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 if p_revision=0 then insert into public.research_products(tenant_id,id,name,marketplace,data,tags) values(p_tenant,p_id,p_name,p_market,p_data,p_tags) returning * into r;
 else update public.research_products set revision=revision+1,name=p_name,marketplace=p_market,data=p_data,tags=p_tags,updated_at=now() where tenant_id=p_tenant and id=p_id and revision=p_revision returning * into r;if not found then raise exception 'Research product changed or unavailable';end if;end if;
 insert into public.research_history(tenant_id,actor_id,action,target_id) values(p_tenant,p_actor,'product_saved',p_id);return to_jsonb(r);
end $$;
create function public.materialize_research(p_actor uuid,p_tenant uuid,p_request uuid,p_product uuid,p_input jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare r private.ai_requests;k jsonb;g uuid;begin
 if not private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 select * into strict r from private.ai_requests where id=p_request and tenant_id=p_tenant and status='succeeded' and task in ('keywords','vision');
 if exists(select 1 from public.research_sessions where tenant_id=p_tenant and id=p_request) then return p_request;end if;
 insert into public.research_sessions(tenant_id,id,product_id,task,input_data,result_data,model,prompt_version) values(p_tenant,p_request,p_product,r.task,p_input,r.result,r.model,r.prompt_version);
 if r.task='keywords' then for k in select value from jsonb_array_elements(r.result->'keywords') loop
  insert into public.research_groups(tenant_id,name) values(p_tenant,k->>'cluster') on conflict(tenant_id,name) do update set updated_at=now() returning id into g;
  insert into public.research_keywords(tenant_id,session_id,group_id,phrase,kind,intent,explanation,evidence) values(p_tenant,p_request,g,k->>'phrase',k->>'kind',k->>'intent',k->>'explanation',k->'facts') on conflict do nothing;
 end loop;end if;
 insert into public.research_history(tenant_id,actor_id,action,target_id,details) values(p_tenant,p_actor,'research_generated',p_request,jsonb_build_object('task',r.task,'model',r.model));return p_request;
end $$;
create function public.review_research_keyword(p_actor uuid,p_tenant uuid,p_id uuid,p_phrase text,p_decision text,p_tags text[],p_group uuid default null,p_update_group boolean default false) returns void language plpgsql security invoker set search_path='' as $$begin
 if not private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 update public.research_keywords set origin=case when phrase<>p_phrase then 'seller_edited' else origin end,phrase=p_phrase,decision=p_decision,tags=p_tags,group_id=case when p_update_group then p_group else group_id end,updated_at=now() where tenant_id=p_tenant and id=p_id;if not found then raise exception 'Keyword unavailable';end if;
 insert into public.research_history(tenant_id,actor_id,action,target_id,details) values(p_tenant,p_actor,'keyword_reviewed',p_id,jsonb_build_object('decision',p_decision));
end $$;
create function public.save_manual_research_keyword(p_actor uuid,p_tenant uuid,p_phrase text,p_tags text[],p_group uuid default null) returns uuid language plpgsql security invoker set search_path='' as $$declare target uuid;begin
 if not private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 insert into public.research_keywords(tenant_id,phrase,decision,tags,group_id,origin) values(p_tenant,p_phrase,'approved',p_tags,p_group,'seller_supplied') on conflict(tenant_id,session_id,normalized) do update set tags=excluded.tags,group_id=excluded.group_id,updated_at=now() returning id into target;
 insert into public.research_history(tenant_id,actor_id,action,target_id) values(p_tenant,p_actor,'manual_keyword_saved',target);return target;
end $$;
create function public.save_research_group(p_actor uuid,p_tenant uuid,p_name text,p_tags text[]) returns uuid language plpgsql security invoker set search_path='' as $$declare target uuid;begin
 if not private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 insert into public.research_groups(tenant_id,name,tags) values(p_tenant,p_name,p_tags) on conflict(tenant_id,name) do update set tags=excluded.tags,updated_at=now() returning id into target;
 insert into public.research_history(tenant_id,actor_id,action,target_id) values(p_tenant,p_actor,'group_saved',target);return target;
end $$;
create function public.archive_research(p_actor uuid,p_tenant uuid,p_id uuid,p_kind text) returns void language plpgsql security invoker set search_path='' as $$begin
 if not private.listing_writer(p_actor,p_tenant) then raise exception 'Writer access required';end if;
 if p_kind='products' then update public.research_products set archived=true,revision=revision+1,updated_at=now() where tenant_id=p_tenant and id=p_id;
 elsif p_kind='sessions' then update public.research_sessions set archived=true,updated_at=now() where tenant_id=p_tenant and id=p_id;
 else raise exception 'Unsupported archive type';end if;
 if not found then raise exception 'Research record unavailable';end if;
 insert into public.research_history(tenant_id,actor_id,action,target_id) values(p_tenant,p_actor,'archived_'||p_kind,p_id);
end $$;
create function public.ai_admin_usage(p_actor uuid,p_start date,p_end date,p_offset integer default 0) returns jsonb language plpgsql security definer set search_path='' as $$begin
 if not private.platform_owner(p_actor) or p_end<p_start or p_end-p_start>366 or p_offset<0 or p_offset>100000 then raise exception 'Invalid owner reporting request';end if;
 return jsonb_build_object('policy',(select to_jsonb(p) from private.ai_policy p),'workspaceLimits',(select coalesce(jsonb_agg(l),'[]') from (select * from private.ai_workspace_limits order by tenant_id offset p_offset limit 50)l),'requests',(select coalesce(jsonb_agg(x),'[]') from (select id,tenant_id,provider,model,task,status,input_tokens,output_tokens,latency_ms,error_category,cost_charged_micro,created_at from private.ai_requests where created_at>=p_start::timestamp at time zone 'UTC' and created_at<(p_end+1)::timestamp at time zone 'UTC' order by created_at desc,id offset p_offset limit 50)x),'total',(select count(*) from private.ai_requests where created_at>=p_start::timestamp at time zone 'UTC' and created_at<(p_end+1)::timestamp at time zone 'UTC'),'summary',(select coalesce(jsonb_agg(x),'[]') from (select provider,task,(created_at at time zone 'UTC')::date as day,count(*) as requests,count(*) filter(where status in ('failed','uncertain')) as errors,count(*) filter(where error_category='rate_limited') as rate_limits,sum(input_tokens) as input_tokens,sum(output_tokens) as output_tokens,round(avg(latency_ms)) as mean_latency_ms,sum(cost_charged_micro) as estimated_or_reserved_cost_micro,count(*) filter(where input_tokens is null or output_tokens is null) as unknown_usage from private.ai_requests where created_at>=p_start::timestamp at time zone 'UTC' and created_at<(p_end+1)::timestamp at time zone 'UTC' group by 1,2,3 order by 3 desc,1,2 limit 2202)x));
end $$;
create function public.ai_model_observation(p_actor uuid,p_provider text,p_model text,p_category text,p_latency integer) returns void language plpgsql security definer set search_path='' as $$begin
 if not private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;
 insert into private.ai_provider_state(provider,model,checked_at,last_category,last_latency_ms) values(p_provider,left(p_model,180),now(),left(p_category,80),p_latency) on conflict(provider) do update set model=excluded.model,checked_at=now(),last_category=excluded.last_category,last_latency_ms=excluded.last_latency_ms;
 insert into private.platform_admin_audit(actor_id,action,target,details) values(p_actor,'ai_model_check',p_provider,jsonb_build_object('model',left(p_model,180),'category',left(p_category,80)));
end $$;
create function public.ai_admin_totals(p_actor uuid,p_start date,p_end date,p_timezone text default 'UTC') returns jsonb language plpgsql security definer set search_path='' as $$begin
 if not private.platform_owner(p_actor) or p_end<p_start or p_end-p_start>366 or p_timezone not in ('UTC','Asia/Calcutta','America/New_York') then raise exception 'Invalid owner reporting request';end if;
 return(select jsonb_build_object('inferenceRequests',count(*),'inferenceErrors',count(*) filter(where status in ('failed','uncertain')),'rateLimits',count(*) filter(where error_category='rate_limited'),'inputTokens',sum(input_tokens),'outputTokens',sum(output_tokens),'estimatedOrReservedCostMicroUSD',sum(cost_charged_micro),'unknownUsageRequests',count(*) filter(where input_tokens is null or output_tokens is null),'meanInferenceLatencyMs',round(avg(latency_ms))) from private.ai_requests where created_at>=p_start::timestamp at time zone p_timezone and created_at<(p_end+1)::timestamp at time zone p_timezone);
end $$;
alter function public.platform_snapshot(uuid,date,date,text,text) rename to platform_snapshot_before_ai;
create function public.platform_snapshot(p_actor uuid,p_start date,p_end date,p_timezone text default 'UTC',p_grain text default 'day') returns jsonb language plpgsql security definer set search_path='' as $$declare base jsonb;begin
 base:=public.platform_snapshot_before_ai(p_actor,p_start,p_end,p_timezone,p_grain);
 return jsonb_set(base,'{providerUsage}',coalesce(base->'providerUsage','{}')||public.ai_admin_totals(p_actor,p_start,p_end,p_timezone));
end $$;
do $$declare r record;begin for r in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('ai_configuration','ai_set_limits','ai_reserve','ai_mark_sent','ai_finish','save_research_product','materialize_research','review_research_keyword','save_research_group','archive_research','ai_admin_usage','ai_model_observation','ai_admin_totals','platform_snapshot','save_manual_research_keyword') loop execute format('revoke all on function %s from public,anon,authenticated',r.signature);execute format('grant execute on function %s to service_role',r.signature);end loop;end $$;
commit;
