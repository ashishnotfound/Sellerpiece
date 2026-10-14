-- Authorized retirement of reyo-image-host / owrztiubkhgfnsyiczzi only.
-- Backups: 30 tables / 52 rows / 2 Auth users / 1 verified physical report.
-- Safe on a fresh Ledgerboard database: no SellerPlus schema means no operation.
begin;
set local timezone='UTC';
do $reset$
declare actual_digest text; item record;
begin
 if not exists(select 1 from pg_namespace where nspname='sellerplus_private') then return; end if;
 if current_setting('app.ledgerboard_reset_project',true) is distinct from 'owrztiubkhgfnsyiczzi' then raise exception 'Explicit verified project context is required'; end if;
 if (select count(*) from auth.users)<>2 or (select count(*) from storage.objects)<>1 then raise exception 'Auth or Storage inventory changed; re-export before reset'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.ai_provider_connections t; if actual_digest <> 'b14e36aef8a6925d23dcdb750b6b5918d91db416429c98a11a41a224c0d0ef22' then raise exception 'Backup no longer matches table ai_provider_connections'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.ai_provider_credentials t; if actual_digest <> '0906132333fc1e4ebc68bc2e0f009923af48041bdb709fda0ee718022cb6ded2' then raise exception 'Backup no longer matches table ai_provider_credentials'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.ai_requests t; if actual_digest <> '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945' then raise exception 'Backup no longer matches table ai_requests'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.ai_settings_audit t; if actual_digest <> '515936c831bd4cf8b20c099db3e5b53f76865a5b175a9d6c82b377d64d22df90' then raise exception 'Backup no longer matches table ai_settings_audit'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.amazon_application_budgets t; if actual_digest <> '52276aa127a5476db3636b1d2680cfd89b16fcdb3d80a126939e11550d94cc81' then raise exception 'Backup no longer matches table amazon_application_budgets'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.amazon_credentials t; if actual_digest <> '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945' then raise exception 'Backup no longer matches table amazon_credentials'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.amazon_oauth_states t; if actual_digest <> '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945' then raise exception 'Backup no longer matches table amazon_oauth_states'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.amazon_request_budgets t; if actual_digest <> '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945' then raise exception 'Backup no longer matches table amazon_request_budgets'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.amazon_request_logs t; if actual_digest <> '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945' then raise exception 'Backup no longer matches table amazon_request_logs'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.cost_profiles t; if actual_digest <> '8313dce5607bd1ef519cda0dff841302a255d7725ab2fac297711fcea3c07038' then raise exception 'Backup no longer matches table cost_profiles'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.expenses t; if actual_digest <> '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945' then raise exception 'Backup no longer matches table expenses'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.goals t; if actual_digest <> '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945' then raise exception 'Backup no longer matches table goals'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.listing_cost_audit t; if actual_digest <> '6b567c8bdefcf14bed0243f43253c4f7f2c5b728baaf855f8d320114a6af38df' then raise exception 'Backup no longer matches table listing_cost_audit'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.listing_drafts t; if actual_digest <> 'd145c55cf1f7213714aa9f2e4bb702e52e2d023a1b8a8b58930a38a1a61556b3' then raise exception 'Backup no longer matches table listing_drafts'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.listing_previews t; if actual_digest <> '4481080a9e47b8cc1375703d8f8e4993d8d75a05d6f203a702584ec487dad151' then raise exception 'Backup no longer matches table listing_previews'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.listing_submission_audit t; if actual_digest <> 'c8b520fa177f97698ff00e6914ff3526e1b6abe1c1d545cd207455ea795342a4' then raise exception 'Backup no longer matches table listing_submission_audit'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.listing_submissions t; if actual_digest <> 'b7ab60559e1c7045d5b6db7754a3678067b837167e0db842a868769f43276a31' then raise exception 'Backup no longer matches table listing_submissions'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.listing_versions t; if actual_digest <> '5e8cbdeb4435da8357f36d7963f042d33c13b1c89b20c76881304597b181b1e3' then raise exception 'Backup no longer matches table listing_versions'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.listings t; if actual_digest <> '7e2e5338d9c698b8afef774055e5f1ecde8c7cb3e3911b4a54107a60cbe06741' then raise exception 'Backup no longer matches table listings'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.marketplaces t; if actual_digest <> '7caf6363a1f89411676d29a259041a3ae3becb1d3f55e5241098d4a6a5ed1fca' then raise exception 'Backup no longer matches table marketplaces'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.order_items t; if actual_digest <> '6bf2729a3f540aa631f7876bcc654f54e13e68a074c9d20f7f4a28da4e7c8701' then raise exception 'Backup no longer matches table order_items'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.orders t; if actual_digest <> '1eb0266c5e376307cee79d35876b93241fd294fc6065085a4b556e84810e6cd3' then raise exception 'Backup no longer matches table orders'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.organization_invites t; if actual_digest <> '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945' then raise exception 'Backup no longer matches table organization_invites'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.organization_members t; if actual_digest <> '2a2321abe845134bc06d94f7aa07802d7b57a4c9a01398f8603bf53c57165b51' then raise exception 'Backup no longer matches table organization_members'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.organizations t; if actual_digest <> 'fd453969e9ef2373d2151eab798a121be029697ad5da9bb5798282ecd66660fe' then raise exception 'Backup no longer matches table organizations'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.profiles t; if actual_digest <> 'e5fc33882ebfe5d5e666592c3c1ad4cc83949bba3996d121506933a46916f22f' then raise exception 'Backup no longer matches table profiles'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.seller_accounts t; if actual_digest <> '10e76c39c7f2dfe255b8e504b85b802fb8597775b6d41fddd33071c414d86557' then raise exception 'Backup no longer matches table seller_accounts'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.seller_marketplaces t; if actual_digest <> 'bf5ab30d2058d49c2b4c7ba98cbff1f4611406994e57b67657e5a68fadc0e497' then raise exception 'Backup no longer matches table seller_marketplaces'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.sync_jobs t; if actual_digest <> '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945' then raise exception 'Backup no longer matches table sync_jobs'; end if;
 select encode(extensions.digest(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),'[]'::jsonb)::text,'sha256'),'hex') into actual_digest from public.sync_state t; if actual_digest <> '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945' then raise exception 'Backup no longer matches table sync_state'; end if;
 drop trigger if exists sellerplus_new_user on auth.users;
drop table public.ai_provider_connections cascade;
drop table public.ai_provider_credentials cascade;
drop table public.ai_requests cascade;
drop table public.ai_settings_audit cascade;
drop table public.amazon_application_budgets cascade;
drop table public.amazon_credentials cascade;
drop table public.amazon_oauth_states cascade;
drop table public.amazon_request_budgets cascade;
drop table public.amazon_request_logs cascade;
drop table public.cost_profiles cascade;
drop table public.expenses cascade;
drop table public.goals cascade;
drop table public.listing_cost_audit cascade;
drop table public.listing_drafts cascade;
drop table public.listing_previews cascade;
drop table public.listing_submission_audit cascade;
drop table public.listing_submissions cascade;
drop table public.listing_versions cascade;
drop table public.listings cascade;
drop table public.marketplaces cascade;
drop table public.order_items cascade;
drop table public.orders cascade;
drop table public.organization_invites cascade;
drop table public.organization_members cascade;
drop table public.organizations cascade;
drop table public.profiles cascade;
drop table public.seller_accounts cascade;
drop table public.seller_marketplaces cascade;
drop table public.sync_jobs cascade;
drop table public.sync_state cascade;
 drop schema sellerplus_private cascade;
 drop schema seller_plus_private cascade;
 -- Only obsolete non-extension public functions/types remaining after table cascade.
 for item in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and not exists(select 1 from pg_depend d where d.classid='pg_proc'::regclass and d.objid=p.oid and d.deptype='e') loop
  execute format('drop function %s cascade',item.signature);
 end loop;
 for item in select t.oid::regtype as name from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname='public' and t.typtype='e' and not exists(select 1 from pg_depend d where d.classid='pg_type'::regclass and d.objid=t.oid and d.deptype='e') loop
  execute format('drop type %s cascade',item.name);
 end loop;
end $reset$;
commit;
