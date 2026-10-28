/** Re-check actual restored rows, even when a bulk restore disabled FK triggers. */
export async function restoredForeignKeys(
  sql: (query: string) => Promise<string>,
) {
  return JSON.parse(
    await sql(`
create temporary table r34_fk_check(name text, invalid bigint);
do $$declare f record; nonnull text; allnull text; pairs text; predicate text;begin
 for f in select c.* from pg_constraint c join pg_namespace n on n.oid=c.connamespace where c.contype='f' and n.nspname in ('public','private') loop
  if f.confmatchtype not in ('s','f') then raise exception 'Unsupported FK match type';end if;
  select string_agg(format('c.%I is not null',ca.attname),' and ' order by k.ord),string_agg(format('c.%I is null',ca.attname),' and ' order by k.ord),string_agg(format('p.%I=c.%I',pa.attname,ca.attname),' and ' order by k.ord)
  into nonnull,allnull,pairs from unnest(f.conkey,f.confkey) with ordinality k(childnum,parentnum,ord)
  join pg_attribute ca on ca.attrelid=f.conrelid and ca.attnum=k.childnum join pg_attribute pa on pa.attrelid=f.confrelid and pa.attnum=k.parentnum;
  predicate:=format('not exists(select 1 from %s p where %s)',f.confrelid::regclass,pairs);
  if f.confmatchtype='s' then predicate:='('||nonnull||') and '||predicate;
  else predicate:='not ('||allnull||') and (not ('||nonnull||') or '||predicate||')';end if;
  execute format('insert into r34_fk_check select %L,count(*) from %s c where %s',f.conrelid::regclass::text||'.'||f.conname,f.conrelid::regclass,predicate);
 end loop;
end $$;
select jsonb_build_object('constraints',count(*),'invalid',coalesce(sum(invalid),0)) from r34_fk_check;`),
  ) as { constraints: number; invalid: number };
}
