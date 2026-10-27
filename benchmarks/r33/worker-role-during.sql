-- Dev B qualification only. Preserve the automatic supabase_admin grant.
begin;
do $$begin
 if current_user<>'postgres' or exists(select 1 from pg_auth_members a join pg_roles r on r.oid=a.roleid join pg_roles g on g.oid=a.grantor where r.rolname='sellerpiece_recommendation_worker' and g.rolname='postgres') then raise exception 'Unexpected worker membership prestate';end if;
end $$;
grant sellerpiece_recommendation_worker to postgres with set true;
grant sellerpiece_recommendation_worker to postgres with inherit false;
commit;
