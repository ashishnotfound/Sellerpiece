begin;
create table private.platform_owners(user_id uuid primary key references public.account_profiles(user_id) on delete cascade,enabled boolean not null default true,created_at timestamptz not null default now());
create table private.platform_activity(user_id uuid primary key references public.account_profiles(user_id) on delete cascade,last_seen timestamptz not null default now());
create table private.platform_events(
 id uuid primary key default gen_random_uuid(),occurred_at timestamptz not null default now(),surface text not null check(surface in ('public','app','admin','system')),
 kind text not null check(kind in ('login_success','login_failure','authenticated_activity','api_error','slow_request','provider_check','page_view','signup','admin_denied')),
 user_id uuid references public.account_profiles(user_id) on delete set null,visitor_hash text,session_hash text,route text not null default '',referrer_host text,
 severity text not null default 'info' check(severity in ('info','warning','error')),category text not null default '',request_id uuid,duration_ms integer,
 provider text,token_input bigint,token_output bigint,cost_minor bigint,currency text,resolved boolean not null default false,
 check(length(route)<=200 and length(category)<=80 and length(referrer_host)<=200),check(visitor_hash is null or length(visitor_hash)=64),check(session_hash is null or length(session_hash)=64)
);
create index platform_events_time on private.platform_events(occurred_at desc,id);
create index platform_events_user on private.platform_events(user_id,occurred_at desc);
create index platform_events_visitor on private.platform_events(visitor_hash,occurred_at) where visitor_hash is not null;
create index platform_events_session on private.platform_events(session_hash,occurred_at,id) where session_hash is not null;
create unique index platform_activity_daily on private.platform_events(user_id,((occurred_at at time zone 'UTC')::date)) where kind='authenticated_activity';
create unique index platform_signup_user on private.platform_events(user_id) where kind='signup' and user_id is not null;
create table private.platform_api_windows(minute timestamptz not null,surface text not null,route text not null,requests bigint not null default 0,failures bigint not null default 0,duration_total bigint not null default 0,max_duration integer not null default 0,primary key(minute,surface,route));
create table private.platform_admin_audit(id uuid primary key default gen_random_uuid(),actor_id uuid not null references public.account_profiles(user_id),action text not null,target text not null,details jsonb not null default '{}',created_at timestamptz not null default now(),check(octet_length(details::text)<2000));
create index platform_admin_audit_actor on private.platform_admin_audit(actor_id,created_at desc);
create table private.platform_providers(id text primary key check(id in ('nvidia','groq')),settings jsonb not null,ciphertext text,key_id text,updated_at timestamptz not null default now(),verified_at timestamptz,http_status integer,latency_ms integer,check(octet_length(settings::text)<4000));
create table private.platform_exports(id uuid primary key default gen_random_uuid(),actor_id uuid not null references public.account_profiles(user_id),format text not null,date_start date not null,date_end date not null,timezone text not null,rows integer not null,created_at timestamptz not null default now());
create index platform_exports_actor on private.platform_exports(actor_id,created_at desc);
do $$declare t text;begin
 foreach t in array array['platform_owners','platform_activity','platform_events','platform_api_windows','platform_admin_audit','platform_providers','platform_exports'] loop
 execute format('alter table private.%I enable row level security',t);
 execute format('revoke all on private.%I from public,anon,authenticated',t);
 execute format('grant all on private.%I to service_role',t);
 execute format('create policy service_access on private.%I to service_role using(true) with check(true)',t);
 end loop;
end $$;
create function private.platform_owner(p_actor uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from private.platform_owners o join public.account_profiles a on a.user_id=o.user_id join auth.users u on u.id=o.user_id where o.user_id=p_actor and o.enabled and a.approval='approved' and u.email_confirmed_at is not null)
$$;
create function public.platform_owner_status(p_actor uuid) returns boolean language sql stable security definer set search_path='' as $$select private.platform_owner(p_actor)$$;
create function public.platform_session_active(p_actor uuid,p_session uuid) returns boolean language sql stable security definer set search_path='' as $$ select private.platform_owner(p_actor) and exists(select 1 from auth.sessions where id=p_session and user_id=p_actor) $$;
create function public.record_platform_event(p_kind text,p_surface text,p_user uuid default null,p_route text default '',p_visitor text default null,p_referrer text default null,p_category text default '',p_request uuid default null,p_duration integer default null,p_provider text default null,p_session text default null) returns void language plpgsql security invoker set search_path='' as $$
begin
 if p_kind='authenticated_activity' and p_user is not null then
  insert into private.platform_activity(user_id,last_seen) values(p_user,now()) on conflict(user_id) do update set last_seen=now() where private.platform_activity.last_seen<now()-interval '5 minutes';
 end if;
 insert into private.platform_events(kind,surface,user_id,route,visitor_hash,session_hash,referrer_host,category,request_id,duration_ms,provider,severity)
 values(p_kind,p_surface,p_user,left(p_route,200),p_visitor,p_session,left(p_referrer,200),left(p_category,80),p_request,p_duration,p_provider,case when p_kind in ('api_error','admin_denied') then 'error' when p_kind in ('slow_request','login_failure') then 'warning' else 'info' end) on conflict do nothing;
end $$;
create function public.record_api_window(p_surface text,p_route text,p_status integer,p_duration integer) returns void language sql security invoker set search_path='' as $$
 insert into private.platform_api_windows(minute,surface,route,requests,failures,duration_total,max_duration) values(date_trunc('minute',now()),p_surface,left(p_route,100),1,case when p_status>=400 then 1 else 0 end,greatest(0,least(p_duration,300000)),greatest(0,least(p_duration,300000)))
 on conflict(minute,surface,route) do update set requests=private.platform_api_windows.requests+1,failures=private.platform_api_windows.failures+excluded.failures,duration_total=private.platform_api_windows.duration_total+excluded.duration_total,max_duration=greatest(private.platform_api_windows.max_duration,excluded.max_duration)
$$;
create function public.platform_snapshot(p_actor uuid,p_start date,p_end date,p_timezone text default 'UTC',p_grain text default 'day') returns jsonb language plpgsql security definer set search_path='' as $$
declare a timestamptz;b timestamptz;result jsonb;
begin
 if not private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;
 if p_end<p_start or p_end-p_start>366 or p_timezone not in ('UTC','Asia/Calcutta','America/New_York') or p_grain not in ('day','week','month') then raise exception 'Invalid reporting window';end if;
 a:=p_start::timestamp at time zone p_timezone;b:=(p_end+1)::timestamp at time zone p_timezone;
 result:=jsonb_build_object('asOf',now(),'timezone',p_timezone,'observedFrom',(select min(occurred_at) from private.platform_events),
 'users',jsonb_build_object('total',(select count(*) from auth.users),'today',(select count(*) from auth.users where created_at>=p_end::timestamp at time zone p_timezone and created_at<b),'week',(select count(*) from auth.users where created_at>=date_trunc('week',p_end::timestamp) at time zone p_timezone and created_at<b),'month',(select count(*) from auth.users where created_at>=date_trunc('month',p_end::timestamp) at time zone p_timezone and created_at<b),
 'activeDay',(select count(distinct user_id) from private.platform_events where kind='authenticated_activity' and occurred_at>=b-interval '1 days' and occurred_at<b),'activeWeek',(select count(distinct user_id) from private.platform_events where kind='authenticated_activity' and occurred_at>=b-interval '7 days' and occurred_at<b),'activeMonth',(select count(distinct user_id) from private.platform_events where kind='authenticated_activity' and occurred_at>=b-interval '30 days' and occurred_at<b),'activeDefinition','Unique authenticated account IDs observed by this application; not current online sessions',
 'loginSuccess',(select count(*) from private.platform_events where kind='login_success' and occurred_at>=a and occurred_at<b),'loginFailure',(select count(*) from private.platform_events where kind='login_failure' and occurred_at>=a and occurred_at<b)),
 'platform',jsonb_build_object('organizations',(select count(*) from public.tenants),'storedSellerConnections',(select count(*) from private.credentials where provider='sp'),'knownCatalogListings',(select count(*) from public.products),'listingDrafts',(select count(*) from public.listing_drafts),'bulkJobs',(select count(*) from public.listing_bulk_jobs),'pendingJobs',(select count(*) from public.listing_bulk_jobs where status='queued'),'activeJobs',(select count(*) from public.listing_bulk_jobs where status='processing'),'completedJobs',(select count(*) from public.listing_bulk_jobs where status='completed'),'failedJobs',(select count(*) from public.listing_bulk_jobs where status='failed'),'unresolvedJobs',(select count(*) from public.listing_bulk_jobs where status='requires_reconciliation'),'syncFailures',(select count(*) from public.sync_jobs where status='failed')),
 'traffic',jsonb_build_object('pageViews',(select count(*) from private.platform_events where kind='page_view' and occurred_at>=a and occurred_at<b),'uniqueVisitors',(select count(distinct visitor_hash) from private.platform_events where kind='page_view' and occurred_at>=a and occurred_at<b),'signupVisitors',(select count(distinct visitor_hash) from private.platform_events where kind='signup' and occurred_at>=a and occurred_at<b),'returningVisitors',(select count(distinct e.visitor_hash) from private.platform_events e where e.kind='page_view' and e.occurred_at>=a and e.occurred_at<b and exists(select 1 from private.platform_events prior where prior.visitor_hash=e.visitor_hash and prior.occurred_at<a)),'definition','Consented random browser identifiers, HMAC-protected; resets after 30 days or storage clearing; not unique people'),
 'api',(select jsonb_build_object('requests',coalesce(sum(requests),0),'failures',coalesce(sum(failures),0),'meanLatencyMs',round(sum(duration_total)::numeric/nullif(sum(requests),0),2),'errorRate',round(sum(failures)::numeric/nullif(sum(requests),0),4)) from private.platform_api_windows where minute>=a and minute<b),
 'database',jsonb_build_object('connected',true,'bytes',pg_database_size(current_database()),'bulkBytes',(select coalesce(sum(pg_total_relation_size(c.oid)),0) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('listing_bulk_jobs','listing_bulk_files'))),
 'worker',(select to_jsonb(w) from private.worker_health w where name='dispatcher'),
 'lastSuccessfulProcessing',(select max(updated_at) from public.listing_bulk_jobs where status='completed'),
 'providerUsage',(select jsonb_build_object('observedChecks',count(*),'inputTokens',sum(token_input),'outputTokens',sum(token_output),'costMinor',sum(cost_minor),'billingAccess','Not configured; no provider billing API assumed') from private.platform_events where kind='provider_check' and occurred_at>=a and occurred_at<b));
 return result||jsonb_build_object(
 'visitorTrend',(select coalesce(jsonb_agg(x order by x.bucket),'[]') from (select date_trunc(p_grain,occurred_at at time zone p_timezone)::date as bucket,count(*) as views,count(distinct visitor_hash) as visitors from private.platform_events where kind='page_view' and occurred_at>=a and occurred_at<b group by 1)x),
 'registrationTrend',(select coalesce(jsonb_agg(x order by x.bucket),'[]') from (select date_trunc(p_grain,created_at at time zone p_timezone)::date as bucket,count(*) as registrations from auth.users where created_at>=a and created_at<b group by 1)x),
 'activeTrend',(select coalesce(jsonb_agg(x order by x.bucket),'[]') from (select date_trunc(p_grain,occurred_at at time zone p_timezone)::date as bucket,count(distinct user_id) as active from private.platform_events where kind='authenticated_activity' and occurred_at>=a and occurred_at<b group by 1)x),
 'conversionTrend',(select coalesce(jsonb_agg(x order by x.bucket),'[]') from (select date_trunc(p_grain,occurred_at at time zone p_timezone)::date as bucket,count(distinct visitor_hash) filter(where kind='page_view') as visitors,count(distinct visitor_hash) filter(where kind='signup') as signups from private.platform_events where kind in ('page_view','signup') and occurred_at>=a and occurred_at<b group by 1)x));
end $$;
create function public.platform_page(p_actor uuid,p_dataset text,p_offset integer default 0,p_query text default '',p_status text default '',p_start date default current_date-30,p_end date default current_date,p_timezone text default 'UTC') returns jsonb language plpgsql security definer set search_path='' as $$
declare rows jsonb;total bigint;a timestamptz;b timestamptz;
begin
 if not private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;
 if p_offset<0 or p_offset>100000 or length(p_query)>100 or p_end<p_start or p_end-p_start>366 or p_timezone not in ('UTC','Asia/Calcutta','America/New_York') then raise exception 'Invalid page';end if;
 a:=p_start::timestamp at time zone p_timezone;b:=(p_end+1)::timestamp at time zone p_timezone;
 if p_dataset='users' then
  select count(*) into total from public.account_profiles a where (p_query='' or a.user_id::text ilike '%'||p_query||'%' or a.full_name ilike '%'||p_query||'%') and (p_status='' or a.approval=p_status);
  select coalesce(jsonb_agg(x),'[]') into rows from (select a.user_id,a.created_at,a.approval,a.full_name,(select last_seen from private.platform_activity s where s.user_id=a.user_id) as last_activity,(select count(*) from public.memberships m where m.user_id=a.user_id) as organization_count,(select coalesce(jsonb_agg(m),'[]') from (select m.tenant_id,m.role from public.memberships m where m.user_id=a.user_id order by m.tenant_id limit 10)m) as memberships,exists(select 1 from public.memberships m join private.credentials c on c.tenant_id=m.tenant_id where m.user_id=a.user_id and c.provider='sp') as stored_amazon_connection from public.account_profiles a where (p_query='' or a.user_id::text ilike '%'||p_query||'%' or a.full_name ilike '%'||p_query||'%') and (p_status='' or a.approval=p_status) order by a.created_at desc,a.user_id offset p_offset limit 50)x;
 elsif p_dataset='organizations' then
  select count(*) into total from public.tenants t where p_query='' or t.id::text ilike '%'||p_query||'%' or t.name ilike '%'||p_query||'%';
  select coalesce(jsonb_agg(x),'[]') into rows from (select t.id,t.name,t.created_at,(select count(*) from public.memberships m where m.tenant_id=t.id) as members,exists(select 1 from private.credentials c where c.tenant_id=t.id and provider='sp') as stored_connection from public.tenants t where p_query='' or t.id::text ilike '%'||p_query||'%' or t.name ilike '%'||p_query||'%' order by t.created_at desc,t.id offset p_offset limit 50)x;
 elsif p_dataset='jobs' then
  select count(*) into total from public.listing_bulk_jobs j where j.updated_at>=a and j.updated_at<b and (p_status='' or j.status=p_status) and (p_query='' or j.id::text ilike '%'||p_query||'%');
  select coalesce(jsonb_agg(x),'[]') into rows from (select j.id,j.tenant_id,j.status,j.updated_at,j.data->>'marketplace' as marketplace,jsonb_array_length(j.data->'rows') as rows,j.data->'counts' as counts,(j.data->>'error') is not null as has_error,j.data->>'validationCursor' as progress from public.listing_bulk_jobs j where j.updated_at>=a and j.updated_at<b and (p_status='' or j.status=p_status) and (p_query='' or j.id::text ilike '%'||p_query||'%') order by j.updated_at desc,j.id offset p_offset limit 50)x;
 elsif p_dataset in ('events','logins') then
  select count(*) into total from private.platform_events e where occurred_at>=a and occurred_at<b and (p_dataset<>'logins' or kind in ('login_success','login_failure')) and (p_status='' or e.severity=p_status) and (p_query='' or e.category ilike '%'||p_query||'%' or e.route ilike '%'||p_query||'%');
  select coalesce(jsonb_agg(x),'[]') into rows from (select id,occurred_at,surface,kind,user_id,route,severity,category,request_id,duration_ms,resolved from private.platform_events e where occurred_at>=a and occurred_at<b and (p_dataset<>'logins' or kind in ('login_success','login_failure')) and (p_status='' or e.severity=p_status) and (p_query='' or e.category ilike '%'||p_query||'%' or e.route ilike '%'||p_query||'%') order by occurred_at desc,id offset p_offset limit 50)x;
 elsif p_dataset='audit' then
  select count(*) into total from private.platform_admin_audit where created_at>=a and created_at<b;
  select coalesce(jsonb_agg(x),'[]') into rows from (select * from private.platform_admin_audit where created_at>=a and created_at<b order by created_at desc,id offset p_offset limit 50)x;
 elsif p_dataset='providers' then
  select count(*) into total from private.platform_providers;
  select coalesce(jsonb_agg(x),'[]') into rows from (select id,settings,key_id,updated_at,verified_at,http_status,latency_ms,(ciphertext is not null) as configured from private.platform_providers order by id offset p_offset limit 50)x;
 elsif p_dataset='exports' then
  select count(*) into total from private.platform_exports where created_at>=a and created_at<b;
  select coalesce(jsonb_agg(x),'[]') into rows from (select * from private.platform_exports where created_at>=a and created_at<b order by created_at desc,id offset p_offset limit 50)x;
 elsif p_dataset='amazon' then
  select count(*) into total from public.sync_jobs where created_at>=a and created_at<b;
  select coalesce(jsonb_agg(x),'[]') into rows from (select id,tenant_id,provider,status,started_at,finished_at,created_at,error_code is not null as has_error from public.sync_jobs where created_at>=a and created_at<b order by created_at desc,id offset p_offset limit 50)x;
 elsif p_dataset='pages' then
  select count(distinct route) into total from private.platform_events where kind='page_view' and occurred_at>=a and occurred_at<b;
  select coalesce(jsonb_agg(x),'[]') into rows from (select e.route,count(*) as views,count(distinct e.visitor_hash) as visitors,count(*) filter(where e.session_hash is not null and not exists(select 1 from private.platform_events prior where prior.kind='page_view' and prior.session_hash=e.session_hash and (prior.occurred_at,prior.id)<(e.occurred_at,e.id))) as landings from private.platform_events e where e.kind='page_view' and e.occurred_at>=a and e.occurred_at<b group by e.route order by views desc,route offset p_offset limit 50)x;
 elsif p_dataset='referrals' then
  select count(distinct coalesce(referrer_host,'Direct / unavailable')) into total from private.platform_events where kind='page_view' and occurred_at>=a and occurred_at<b;
  select coalesce(jsonb_agg(x),'[]') into rows from (select coalesce(referrer_host,'Direct / unavailable') as source,count(*) as views,count(distinct visitor_hash) as visitors from private.platform_events where kind='page_view' and occurred_at>=a and occurred_at<b group by 1 order by views desc,source offset p_offset limit 50)x;
 else raise exception 'Unsupported platform dataset';end if;
 return jsonb_build_object('items',rows,'total',total,'pageSize',50,'offset',p_offset);
end $$;
create function public.platform_provider_save(p_actor uuid,p_id text,p_settings jsonb,p_ciphertext text default null,p_key_id text default null,p_revoke boolean default false) returns void language plpgsql security definer set search_path='' as $$
begin
 if not private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;
 insert into private.platform_providers(id,settings,ciphertext,key_id) values(p_id,p_settings,case when p_revoke then null else p_ciphertext end,case when p_revoke then null else p_key_id end)
 on conflict(id) do update set settings=excluded.settings,ciphertext=case when p_revoke then null else coalesce(p_ciphertext,private.platform_providers.ciphertext) end,key_id=case when p_revoke then null else coalesce(p_key_id,private.platform_providers.key_id) end,verified_at=case when p_revoke or p_ciphertext is not null then null else private.platform_providers.verified_at end,http_status=case when p_revoke or p_ciphertext is not null then null else private.platform_providers.http_status end,updated_at=now();
 insert into private.platform_admin_audit(actor_id,action,target,details) values(p_actor,'provider_configuration',p_id,jsonb_build_object('credentialChanged',p_ciphertext is not null,'revoked',p_revoke,'enabled',p_settings->'enabled'));
end $$;
create function public.platform_provider_secret(p_actor uuid,p_id text) returns text language plpgsql security definer set search_path='' as $$begin if not private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;return(select ciphertext from private.platform_providers where id=p_id);end $$;
create function public.platform_provider_observation(p_actor uuid,p_id text,p_status integer,p_latency integer) returns void language plpgsql security definer set search_path='' as $$begin if not private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;update private.platform_providers set verified_at=case when p_status between 200 and 299 then now() end,http_status=p_status,latency_ms=p_latency where id=p_id;insert into private.platform_admin_audit(actor_id,action,target,details) values(p_actor,'provider_connection_check',p_id,jsonb_build_object('httpStatus',p_status,'latencyMs',p_latency));end $$;
create function public.platform_account_action(p_actor uuid,p_target uuid,p_action text) returns void language plpgsql security definer set search_path='' as $$begin
 if not private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;
 if p_target=p_actor or exists(select 1 from private.platform_owners where user_id=p_target) or p_action not in ('suspend','restore') then raise exception 'Account action is not allowed';end if;
 update public.account_profiles set approval=case when p_action='suspend' then 'suspended' else 'approved' end,updated_at=now() where user_id=p_target;
 if not found then raise exception 'Account unavailable';end if;
 insert into private.platform_admin_audit(actor_id,action,target) values(p_actor,'account_'||p_action,p_target::text);
end $$;
create function public.platform_resolve_event(p_actor uuid,p_id uuid) returns void language plpgsql security definer set search_path='' as $$begin if not private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;update private.platform_events set resolved=true where id=p_id;insert into private.platform_admin_audit(actor_id,action,target) values(p_actor,'event_resolved',p_id::text);end $$;
create function public.platform_export_record(p_actor uuid,p_format text,p_start date,p_end date,p_timezone text,p_rows integer) returns void language plpgsql security definer set search_path='' as $$begin if not private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;insert into private.platform_exports(actor_id,format,date_start,date_end,timezone,rows) values(p_actor,p_format,p_start,p_end,p_timezone,p_rows);insert into private.platform_admin_audit(actor_id,action,target,details) values(p_actor,'operational_export',p_format,jsonb_build_object('start',p_start,'end',p_end,'rows',p_rows));end $$;
create function public.platform_retention_preview(p_actor uuid) returns jsonb language plpgsql security definer set search_path='' as $$begin if not private.platform_owner(p_actor) then raise exception 'Platform owner access required';end if;return jsonb_build_object('dryRun',true,'operationalEventsOver30Days',(select count(*) from private.platform_events where kind not in ('page_view','signup') and occurred_at<now()-interval '30 days'),'visitorEventsOver90Days',(select count(*) from private.platform_events where kind in ('page_view','signup') and occurred_at<now()-interval '90 days'),'resolvedOriginalFilesOver90Days',(select count(*) from public.listing_bulk_files f join public.listing_bulk_jobs j on j.tenant_id=f.tenant_id and j.id=f.id where f.created_at<now()-interval '90 days' and j.status='completed' and j.data->>'feedId' is not null),'automaticDeletionEnabled',false);end $$;
do $$declare r record;begin
 for r in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where (n.nspname='public' and p.proname in ('platform_session_active','platform_owner_status','record_platform_event','record_api_window','platform_snapshot','platform_page','platform_provider_save','platform_provider_secret','platform_provider_observation','platform_account_action','platform_resolve_event','platform_export_record','platform_retention_preview')) or (n.nspname='private' and p.proname='platform_owner') loop
 execute format('revoke all on function %s from public,anon,authenticated',r.signature);execute format('grant execute on function %s to service_role',r.signature);
 end loop;
end $$;
commit;
